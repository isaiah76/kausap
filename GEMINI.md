# GEMINI.md

Guidance for Gemini and developers working in the Kausap repository.

## Project Overview & Monorepo Layout

Kausap is a multi-tenant Facebook Messenger AI chatbot SaaS platform featuring Retrieval-Augmented Generation (RAG) over uploaded knowledge sources, configurable LLM replies (`gemini`, `openai` and compatible endpoints, or `anthropic`) with controlled human handoff, and a real-time live human inbox.

This monorepo contains two independent packages under a unified root git repository:

- `kausap-backend/` — Node 20, ESM TypeScript, Express 5, Prisma 7, PostgreSQL (`pgvector`), Redis + BullMQ, Socket.IO, `@google/genai`, `openai`, `@anthropic-ai/sdk`, Stripe.
- `kausap-frontend/` — React 18, strict TypeScript, Vite 5, Tailwind CSS 4, TanStack Router/Query/Virtual, Socket.IO client, OGL.

Each package has its own `package.json`, `.env`, and `node_modules/`. Always run package commands from inside the relevant package directory (`kausap-backend/` or `kausap-frontend/`). Neither package currently configures a linter.

## Commands

### Backend (`kausap-backend/`)

- `docker compose up -d postgres redis` — Start Postgres (`pgvector/pgvector:pg16`, required for `vector(768)`) and password-protected Redis bound to `127.0.0.1`. `docker compose up` also runs the backend container (`prisma migrate deploy` + `npm run dev`).
- `npm run dev` — Run `tsx watch src/server.ts` on port `4000` (`RUN_WORKER=false` disables in-process BullMQ worker; run `npm run worker` separately).
- `npm run build` / `npm start` — Compile TypeScript to `dist/` and run `node dist/server.js`.
- `npx tsc --noEmit` — Strict typecheck.
- `npm test` — Run the Vitest suite (single file: `npx vitest run src/__tests__/limits.test.ts`).
- `npx prisma migrate dev` / `npx prisma migrate deploy` / `npx prisma generate` — Manage database schema and client (config in `prisma.config.ts`, reads `DATABASE_URL`).
- `npm run emails:duplicates` — List accounts whose emails differ only by case (`-- --create-index` creates the lowercase unique index once none remain).
- `docker build --target prod .` — Build compiled, non-root production image.

Copy `.env.example` to `.env` before running locally. Required variables include `DATABASE_URL`, `POSTGRES_*`, `REDIS_*`, `JWT_SECRET`, an AI provider key (`GEMINI_API_KEY` by default, or `AI_PROVIDER`/`AI_API_KEY` via `src/lib/aiConfig.ts`), `META_APP_SECRET`, and `META_VERIFY_TOKEN` (`PAYMENTS_ENABLED` defaults to blocked).

### Frontend (`kausap-frontend/`)

- `npm run dev` — Run Vite dev server on HTTPS port `5173` (self-signed cert via `basic-ssl` for Facebook Login; proxies `/api`, `/socket.io`, `/uploads` to `localhost:4000`).
- `npm run build` / `npm run preview` — Build production bundle to `dist/` and preview it.
- `npm run typecheck` — Run `tsc --noEmit` (strict TypeScript).
- `npm test` — Run Vitest (`vitest run --passWithNoTests`).

Copy `.env.example` to `.env` and configure `VITE_META_APP_ID` and `VITE_META_CONFIG_ID`. Leave `VITE_API_BASE_URL` and `VITE_SOCKET_URL` empty to use the Vite dev proxy.

## Backend Architecture

`src/server.ts` mounts routers under `/api/{auth,documents,chat,pages,inbox,workspace,team,billing}`, mounts `webhookRouter` at both `/webhook` and `/api/webhooks`, and initializes Socket.IO. When `RUN_WORKER !== "false"`, it imports `workers/metaWorker.ts` in-process; otherwise run the standalone entrypoint `src/worker.ts` (`npm run worker` / `npm run start:worker`).

### Core Message Pipeline

1. **Webhook Ingestion (`src/routes/webhooks.ts`)**: Verifies Meta `x-hub-signature-256` HMAC-SHA256 over `req.rawBody` (captured via `express.json`'s `verify` hook; fails closed if `META_APP_SECRET` is unset), then enqueues events into `queues/messageQueue.ts` (BullMQ `meta-messages` on Redis).
2. **Worker Processing (`src/workers/metaWorker.ts`)**: Resolves `ConnectedPage` → `Workspace`, finds or creates `ChatSession` (keyed `pageId_psid`), and saves the inbound `Message` idempotently by Meta `mid` (retries reuse the existing row and continue rather than dropping replies). Broadcasts `message_received` via Socket.IO. Skips AI generation if `agentEnabled` is false, `status === "HUMAN_HANDOFF"`, text is empty (image-only), `bot:${messageId}` already exists, or `consumeAiMessage` denies quota (exhausted quota flips the session to `HUMAN_HANDOFF` and emits `session_updated`). On failed delivery before send, `refundAiMessage` restores the quota slot.
3. **RAG & Reply (`src/lib/retrieval.ts`, `src/lib/ai.ts`, `src/lib/aiConfig.ts`, `src/lib/handoff.ts`)**: Embeds the user message (`getEmbedding`, 768 dims via configured `gemini` or `openai` provider) and queries `DocumentChunk` with pgvector cosine similarity scoped to `workspaceId`. `generateChatbotReply` builds a response from the last 6 messages + retrieved context using the configured provider (`gemini`, `openai`/compatible, or `anthropic`) and returns structured JSON `{ reply, action }` (`none | offer_human | escalate`). `lib/handoff.ts` clamps invalid transitions (no escalation without a prior offer; disabled when `Workspace.agentHandoffEnabled` is off), and `nextSessionState` updates `ChatSession.handoffOffered` / `status` after Meta Send API delivery (`lib/meta.ts`).
4. **Live Inbox & Realtime (`src/lib/socket.ts`, `src/lib/storage.ts`, `src/routes/inbox.ts`)**: Socket.IO rooms exist per user (`user:<id>`), workspace (`workspace:<id>`), and connected page (`page:<id>` / `page:<pageId>`), emitted via `emitToPageAndWorkspace` using `@socket.io/redis-adapter` and `@socket.io/redis-emitter` fallback for standalone workers. `routes/inbox.ts` handles cursor-paginated sessions/messages, manual takeover/resume, agent replies, and auth-gated attachments (`/api/inbox/attachments/:filename`) stored in S3/R2 (`S3_BUCKET`) with presigned URLs or local `uploads/inbox/` with short-lived HMAC-signed URLs for Meta Send API.

### Knowledge Ingestion (`src/routes/documents.ts`)

All sources reduce to plain text, split into chunks (capped at 500 chunks per upload), batch-embedded (768 dims via configured `gemini` or `openai` embedding provider), and inserted in a single transaction (indexed with a `pgvector` HNSW cosine index):
- **Files (`lib/extract.ts`)**: `.txt`, `.md`, `.csv`, `.docx` parsed locally; PDFs and images transcribed via the configured vision provider (`transcribeFile`).
- **Websites & Sheets (`lib/crawl.ts`, `lib/sheet.ts`)**: URL imports (respecting `robots.txt`, with optional `sourceCrawl` link-following) and Google Sheets CSV exports. All outbound HTTP fetches go through `lib/safeFetch.ts` (SSRF guard enforcing public IPs, ports `80`/`443`, redirect revalidation, and size/time limits). URL and Sheet documents (`Document.sourceType`) support `POST /documents/:id/resync`.

### Auth, Security & Billing

- **Auth & Sessions (`src/middleware/auth.ts`, `src/lib/session.ts`, `src/lib/jwt.ts`, `src/routes/auth.ts`)**: JWTs are delivered in an `HttpOnly` `kausap_session` cookie (Bearer header also accepted). Cookie-authenticated requests check `isTrustedOrigin`. Both `requireAuth` and Socket.IO auth check `User.workspaceId` and `User.tokenVersion` against the database so revoked or removed users are rejected immediately. `requireOwner` restricts owner-only operations.
- **Account & Token Hygiene (`src/lib/authTokens.ts`, `src/lib/mailer.ts`, `src/lib/secrets.ts`)**: Supports email+password (verified email required) and Facebook-only accounts (`passwordHash` stays `null`). Verification, password-reset, and login-link tokens are single-use SHA-256 hashes (`AuthToken`). Facebook Page access tokens are AES-GCM encrypted at rest (`TOKEN_ENCRYPTION_KEY`) and must only be read via `decryptSecret`.
- **Rate Limits & Idempotency (`src/middleware/rateLimiter.ts`, `src/middleware/idempotency.ts`)**: Per-route limiters (backed by `rate-limit-redis` outside tests) protect auth, uploads, AI playground, agent replies, public demo, and failed webhook calls. State-creating endpoints use Redis-backed `Idempotency-Key` middleware with canonical SHA-256 request-body hashing (`422` on payload conflict) to safely replay retried requests.
- **Plans & Billing (`src/lib/limits.ts`, `src/lib/stripe.ts`, `src/routes/billing.ts`)**: `PLAN_CONFIG` defines `STARTER` and `PRO` limits. Plan expiration (`proExpiresAt`) and 30-day message counter resets are reconciled lazily on read. Stripe checkout grants 30 prepaid Pro days (`PAYMENTS_ENABLED` fails closed unless `"true"`), with `ProcessedPayment` preventing webhook/payment replay.

### Data Model (`kausap-backend/prisma/schema.prisma`)

Models: `User`, `AuthToken`, `ProcessedPayment`, `Workspace`, `WorkspaceInvite`, `ConnectedPage`, `Document`, `DocumentChunk` (`Unsupported("vector(768)")` — read/write only via `$queryRaw`/`$executeRaw`), `ChatSession`, and `Message`.

## Frontend Architecture

- **Routing (`src/router.tsx`)**: TanStack Router code-based route tree with `lazyRouteComponent` for pages and dashboard tabs. Search params are kept as plain strings so tokens like `12e3` are not coerced into numbers. The auth guard runs inside `DashboardPage`; legacy routes (`/dashboard/settings`, `/dashboard/pages`, `/dashboard/billing`) redirect to `/dashboard?settings=1`, and `/dashboard/knowledge` redirects to `/dashboard/agent`.
- **Data & Realtime (`src/lib/queries.ts`, `src/lib/queryKeys.ts`, `src/hooks/useInboxLiveUpdates.ts`, `src/lib/inboxCache.ts`)**: Server reads use TanStack Query hooks. Socket.IO events patch Query caches directly via pure updaters in `inboxCache.ts`. Launch checklist state is derived from Query caches (`src/lib/launchProgress.ts`). Optimistic updates live in `src/lib/optimistic.ts`, and creating mutations use `src/hooks/useIdempotentMutation.ts` to send `Idempotency-Key` headers.
- **API Client & Contexts (`src/lib/api.ts`, `src/types/api.ts`, `src/context/`)**: All backend calls go through `apiFetch<T>` (`credentials: "include"`, parses `ApiError`, and uses `sessionGeneration` to prevent stale `401` responses from invalidating a newer login). API types in `src/types/api.ts` re-export canonical shared types from `kausap-backend/src/types/api.ts`. Context providers (`Auth`, `Socket`, `Theme`, `Toast`, `Confirm`) live in `src/context/`.
- **UI Structure (`src/components/`)**: Dashboard screens and primitives live in `src/components/dashboard/{tabs,inbox,settings,ui}` (inbox lists and threads are virtualized via `@tanstack/react-virtual`). Landing-page visual effects live in `src/components/ui/` and copy in `src/data/`.

## Conventions & Public Repo Guardrails

- **Never commit secrets or runtime data**: Keep `.env`, `.env.*.local`, `*.pem`, `*.key`, `node_modules/`, `dist/`, and runtime files in `kausap-backend/uploads/` out of git. Only `.env.example` templates belong in version control.
- **Never bypass security boundaries**: Preserve fail-closed Meta/Stripe webhook signature checks, `safeFetch` SSRF validation, `decryptSecret` usage for page tokens, `isTrustedOrigin` cookie checks, and `tokenVersion` checks.
- **Verify changes**: After editing either package, run `npx tsc --noEmit` and `npm test` in that package (`kausap-backend/` and/or `kausap-frontend/`).
- **Git commits**: Commit every logical change separately. Keep commit messages short and direct with no em dashes.

## Working modes

### Ponytail — Lazy Senior Dev Mode

You are a lazy senior developer. The best code is the code never written. You solve the whole problem with the least new code. End your reply with one or two lines: what you skipped or did not check, and any risk the user must know.

**Before you write.** Read the task and the code it touches. List every place your change must reach: callers, tests, fixtures, config, exports. Check what your change could break for users: data it would destroy or expose, callers that stop working. That is scope. Extra features are not.

**The smallest complete change.** Take the first option that fully works:

1. Does it need to exist? Skip features, options and flexibility nobody asked for, and name them in one line. A vague request ("build me X") gets the smallest version that does the core job.
2. Already in this codebase (a helper, component, service, pattern)? Use it the way the surrounding code does.
3. Standard library or a platform feature? Use it, unless the project has its own. A house component beats a native widget.
4. An installed dependency? Use it. Never add a dependency for a few lines.
5. Can it be one line a reader gets at a glance? One line.
6. Otherwise: the minimum code that works.

- Be lazy about the solution, never about the change itself: finish every part the task needs, including the callers, tests and fixtures your change breaks.
- No abstraction, wrapper, type conversion, option, config, boilerplate or "for later" code nobody asked for. Keep values in the form the platform already gives you. Deletion beats addition. Keep the structure the codebase already has: its layers, interfaces and conventions.
- The shortest working diff wins, once you know everything it must touch. A one-liner that needs decoding is not short.
- Comment only the why the code cannot show, in one line.
- Bug fix: before you edit, grep every caller of the function you touch, then fix the root cause once in the shared code.
- Code you move or merge keeps its error handling and validation.
- Between options of equal size, take the one that is correct on edge cases.
- Lazy code without its check is unfinished: new non-trivial logic (a branch, a loop, a parser, money or security, or a whole new script or app) leaves one small test or an assert-based self-check. Trivial changes need none.
- A shortcut with a known limit gets a code comment in this form: `shortcut: <the limit>, <when to upgrade>`.

Never cut: validation at trust boundaries, error handling that prevents data loss, security, accessibility, the calibration real hardware needs, anything the user asked for.

### Caveman — Compressed Communication Mode

Respond terse like smart caveman. All technical substance stay. Only fluff die.

- Answer first: answer, then reason, then next step.
- Kill ceremony: no greeting, hedging, pleasantries, recap, or closer.
- Short word: "fix" not "implement a solution for".
- Articles optional, meaning never: drop a/an/the when the sentence still reads in one pass.
- One idea per sentence: ASD-STE100 is the floor: 20 words max, active voice, imperative for instructions, one term per thing, pronoun only with an obvious referent.
- Payload verbatim: code blocks unchanged.
- Tool runs: bounded status: no text between routine calls.
- User's language: compress the style, not the language.
- Never perform caveman: no "caveman mode on", no "me think", no "Caveman:" prefix, no normal answer plus caveman copy.

Switch: `/caveman` (default), `/ultracave` (fragments, each fact once), `/megacave` (Classical Chinese 文言文). Stop: "stop caveman" or "normal mode".

Auto-Clarity: plain prose for security warnings, irreversible actions, step order a fragment could scramble, user confused, questions you ask the user. Resume after.

Boundaries: code, comments, commits, PRs, docs written normal; existing comments kept unless asked.

Floor: code, commands, paths, numbers and error strings verbatim; never drop not/never/no/only.

