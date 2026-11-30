# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Layout

Kausap = multi-tenant Facebook Messenger chatbot SaaS (RAG over uploaded docs, configurable AI replies, live human inbox). This monorepo contains `kausap-backend/` and `kausap-frontend/` as two separate packages, each with its own `package.json`, `.env`, and `node_modules`. Run commands from inside the relevant subdir. Backend has vitest (`npm test`, single file: `npx vitest run src/__tests__/limits.test.ts`); frontend has vitest too (`npm test`) plus `npm run typecheck` (strict TypeScript); neither has a linter.

`kausap-backend/.agents|.claude|.cursor/skills` are Prisma-generated skills (`prisma skills sync` postinstall), not project rules.

## Git commits

Commit every logical change separately. Keep commit messages short and direct with no em dashes.

## Commands

Backend (`kausap-backend/`, Node 20, ESM TypeScript, Express 5, Prisma 7):
- `docker compose up -d postgres redis` — Postgres (`pgvector/pgvector:pg16`, required for `vector(768)`) and Redis (password-protected) bound to 127.0.0.1. `docker compose up` also runs the backend container (runs `prisma migrate deploy` then `npm run dev`).
- `npm run dev` — `tsx watch src/server.ts` (port 4000)
- `npm run emails:duplicates` — lists accounts whose emails differ only by case; `-- --create-index` adds the unique index once none remain.
- `docker build --target prod .` — production image (compiled, non-root); compose uses the `dev` target.
- `npm run build` — `tsc` to `dist/`; `npm start` runs it. Use `npx tsc --noEmit` as the typecheck.
- `npx prisma migrate dev` / `npx prisma migrate deploy` / `npx prisma generate` — config in `prisma.config.ts` (reads `DATABASE_URL`)
- Copy `.env.example` → `.env`. Required: `JWT_SECRET`, `DATABASE_URL`, Redis vars, AI provider key (defaults to `GEMINI_API_KEY`, or `AI_PROVIDER`/`AI_API_KEY`/provider keys via `lib/aiConfig.ts`), `META_APP_SECRET`/`META_VERIFY_TOKEN`. `PAYMENTS_ENABLED` defaults to blocked.

Frontend (`kausap-frontend/`, React 18 + TypeScript + Vite 5 + Tailwind 4 + TanStack Query/Router/Virtual):
- `npm run dev` (port 5173, HTTPS via basic-ssl for Facebook Login; proxies `/api`, `/socket.io`, `/uploads` to `localhost:4000`), `npm run build`, `npm run preview`, `npm run typecheck`, `npm test`
- `.env`: `VITE_META_APP_ID`, `VITE_META_CONFIG_ID`; `VITE_API_BASE_URL`/`VITE_SOCKET_URL` empty = use the Vite proxy.

## Backend architecture

`src/server.ts` mounts routers under `/api/{auth,documents,chat,pages,inbox,workspace,team,billing}`, plus `/webhook` and `/api/webhooks` (same `webhookRouter`), and starts Socket.IO. Unless `RUN_WORKER=false`, it also imports `workers/metaWorker.ts` in-process; otherwise run `src/worker.ts` (`npm run worker` / `npm run start:worker`).

Core message pipeline (spans several files):
1. `routes/webhooks.ts` — verifies Meta `x-hub-signature-256` (HMAC over `req.rawBody`, which `express.json`'s `verify` hook preserves; fails closed if `META_APP_SECRET` unset), then enqueues to `queues/messageQueue.ts` (BullMQ queue `meta-messages`, ioredis).
2. `workers/metaWorker.ts` — resolves `ConnectedPage` → `Workspace`, finds or creates `ChatSession` (keyed `pageId_psid`), saves the user `Message` idempotently by Meta `mid` (retries must not drop messages), emits to the inbox over Socket.IO, then skips the AI if: agent disabled, session is `HUMAN_HANDOFF`, empty text (image-only), or quota exhausted (`consumeAiMessage` — quota exhaustion also flips the session to `HUMAN_HANDOFF`).
2b. Reply JSON: `generateChatbotReply` returns `{reply, action}` (`none|offer_human|escalate`); `lib/handoff.ts` clamps the action (no escalate without a prior offer; nothing if `Workspace.agentHandoffEnabled` is off) and `nextSessionState` sets `ChatSession.handoffOffered`/`HUMAN_HANDOFF`. The worker applies it after the Meta send.
3. `lib/retrieval.ts` — embeds the query (`lib/ai.ts` `getEmbedding`, 768 dims via configured `gemini` or `openai` embedding provider) and runs a raw pgvector cosine query on `DocumentChunk` scoped by `workspaceId`; `lib/ai.ts` `generateChatbotReply` builds the reply via `lib/aiConfig.ts` (`gemini`, `openai`/compatible, or `anthropic`) from last 6 messages + retrieved context; `lib/meta.ts` sends it via the Send API.
4. `lib/socket.ts` — Socket.IO rooms per workspace and per page (`emitToPageAndWorkspace`), using `@socket.io/redis-adapter` + `@socket.io/redis-emitter` when `SOCKET_REDIS_ADAPTER !== "false"`. `routes/inbox.ts` handles takeover/replies and auth-gated attachments (`/api/inbox/attachments/:filename`) backed by `lib/storage.ts` (S3/R2 presigned URLs or short-lived HMAC-signed local URLs for Meta Send API).

Knowledge sources (`routes/documents.ts`): every source becomes text, then chunk → batch-embed → transactional insert. `lib/extract.ts` (txt/md/csv/docx local; PDF and images via configured vision provider `transcribeFile`), `lib/crawl.ts` (respects `robots.txt`) + `lib/sheet.ts` for URL/Google Sheet imports, all fetching through `lib/safeFetch.ts` (SSRF guard: public addresses only, ports 80/443). `Document.sourceType` FILE/URL/SHEET; URL/SHEET docs support `POST /documents/:id/resync`.

Plans/quota: `lib/limits.ts` `PLAN_CONFIG` (STARTER/PRO: model, monthly messages, doc cap, social connections). Usage is lazily reconciled on read — PRO auto-downgrades when `proExpiresAt` passes, and the 30-day message counter resets there. Billing is prepaid 30-day Pro via Stripe (`lib/stripe.ts`, `routes/billing.ts`), gated by `PAYMENTS_ENABLED`.

Auth: JWT via `signToken` (`lib/jwt.ts`) delivered in the HttpOnly `kausap_session` cookie (`lib/session.ts` `startSession`; the Bearer header is still accepted; cookie-authenticated writes also need an allowed `Origin`, so frontend and API must share a site; the frontend never reads the token; payload carries `tv` = `User.tokenVersion`, bump it to end all sessions). `requireAuth`/`requireOwner` in `middleware/auth.ts`. Two account kinds in `routes/auth.ts`: email+password (`passwordHash` set, email must be verified before login) and Facebook-only (`passwordHash` null, never gets one). Verification/reset links are single-use hashed `AuthToken` rows (`lib/authTokens.ts`) mailed via `lib/mailer.ts` (SMTP; prints to the console when `SMTP_HOST` is unset outside production). Page access tokens are AES-GCM encrypted at rest (`lib/secrets.ts`, `TOKEN_ENCRYPTION_KEY`): read `ConnectedPage.accessToken` only through `decryptSecret`. Rate limiters in `middleware/rateLimiter.ts`. CORS origins from `lib/corsOrigins.ts` (`ALLOWED_ORIGINS` → `FRONTEND_URL` → localhost). `app.set("trust proxy", 1)` is intentional (ngrok/Cloudflare/Nginx).

Data model (`prisma/schema.prisma`): `User`, `Workspace` (plan/usage/agent config), `WorkspaceInvite` (team), `ConnectedPage`, `Document` → `DocumentChunk` (`Unsupported("vector(768)")` — read/write only via `$queryRaw`/`$executeRaw`), `ChatSession`, `Message`.

## Frontend architecture

- `src/router.tsx` — TanStack Router, code-based tree; pages and tabs use `lazyRouteComponent`. Search params are validated and kept as plain strings (default parsing would turn tokens like `12e3` into numbers). The dashboard auth guard is inside `DashboardPage` (so the lazy page can preload); `settings`/`pages`/`billing` redirect to `/dashboard?settings=1` (Settings is a popup), `knowledge` to `/dashboard/agent`. `PageFade` (keyed per top-level page, and per tab in `DashboardPage`) gives the fade on page switches.
- Data: every server read is a TanStack Query hook in `src/lib/queries.ts` (keys in `queryKeys.ts`). Socket events update the caches (`hooks/useInboxLiveUpdates.ts`, pure updaters in `lib/inboxCache.ts`). The launch checklist is derived from the pages/agent/documents/usage caches (`lib/launchProgress.ts`), so it updates whenever a mutation updates them — do not reintroduce window events. Optimistic mutations use `lib/optimistic.ts`; creating actions use `hooks/useIdempotentMutation.ts` (sends `Idempotency-Key`, which the backend's `middleware/idempotency.ts` replays).
- `src/context/` — Auth (backed by Query), Socket, Theme, Toast, Confirm providers (hooks like `useAuth`, `useSocketEvent` live alongside).
- `src/lib/api.ts` — `apiFetch<T>(endpoint, opts)`: prepends `/api` (or `VITE_API_BASE_URL`), sends the session cookie (`credentials: "include"`; `kausap_user` in `localStorage` only marks that a session exists), JSON-parses, and throws `ApiError` with `.status`/`.code`. Use it for all backend calls. `facebookSdk.ts` loads/handles Facebook Login. API types in `src/types/api.ts` re-export canonical backend types from `kausap-backend/src/types/api.ts`.
- `src/components/dashboard/{tabs,inbox,settings,ui}` — dashboard tab screens, their parts (inbox list/thread/composer are virtualized; settings sections), and shared UI primitives (incl. Skeleton/EmptyState/ErrorState); `src/components/ui` — landing-page visual effects (Aurora, Plasma, etc.).
- Landing copy/content is in `src/data/`; global styles in `src/index.css` and `src/styles/`.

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
