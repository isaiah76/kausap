<div align="center">

<h1>Kausap</h1>

<p>
  <strong>Multi-workspace Facebook Messenger AI Agents chatbot platform</strong> with RAG, auto-replies, confirmed human handoff, and a real-time team inbox.
</p>

<p>
  <a href="https://github.com/isaiah76/kausap/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/isaiah76/kausap/ci.yml?branch=main&style=flat-square&label=CI" alt="CI" /></a>
  <img src="https://img.shields.io/badge/TypeScript-5.x%20%2F%207.x-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript" />
  <img src="https://img.shields.io/badge/Node.js-20-339933?style=flat-square&logo=nodedotjs&logoColor=white" alt="Node.js 20" />
  <img src="https://img.shields.io/badge/React-18-61DAFB?style=flat-square&logo=react&logoColor=black" alt="React 18" />
  <img src="https://img.shields.io/badge/Express-5-000000?style=flat-square&logo=express&logoColor=white" alt="Express 5" />
  <img src="https://img.shields.io/badge/Prisma-7-2D3748?style=flat-square&logo=prisma&logoColor=white" alt="Prisma 7" />
  <img src="https://img.shields.io/badge/PostgreSQL-pgvector-4169E1?style=flat-square&logo=postgresql&logoColor=white" alt="PostgreSQL pgvector" />
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-green?style=flat-square" alt="MIT License" /></a>
</p>

<p>
  <a href="#features">Features</a> ·
  <a href="#architecture">Architecture</a> ·
  <a href="#quick-start">Quick Start</a> ·
  <a href="#development--testing">Development</a>
</p>

<br />

<img src="preview.gif" alt="Kausap Dashboard and Live Inbox Preview" width="880" />

</div>

<br />

---

## Features

- **RAG Knowledge Engine**
  - Chunks and batch-embeds knowledge into `768`-dimensional vectors (`gemini-embedding-001` or `text-embedding-3-small`) stored in PostgreSQL `pgvector`, always scoped to the workspace.
  - Parses `.txt`, `.md`, `.csv`, and `.docx` locally; transcribes PDFs and images (such as menus and price lists) using the configured vision model; imports website URLs (with optional linked-page crawling) and Google Sheets with manual re-sync.
- **Controlled AI Handoff & Live Inbox**
  - Real-time Socket.IO inbox with cursor-paginated sessions/messages, virtualized lists and threads (`@tanstack/react-virtual`), manual takeover/resume, and image replies.
  - Supports **Google Gemini**, **OpenAI** (plus OpenAI-compatible APIs such as OpenRouter, Groq, and Ollama), and **Anthropic** with structured `{ reply, action }` JSON output, and server-side state guards enforce a two-step handoff: the bot offers human support first and escalates to `HUMAN_HANDOFF` only after the customer confirms.
- **Reliable Webhook Pipeline**
  - Signature-verified Meta webhooks (`x-hub-signature-256`) enqueue into BullMQ on Redis so ingestion responds fast and retries safely.
  - Messages are persisted idempotently by Meta `mid` (and `bot:${mid}`), with automatic workspace quota refunds if an AI reply fails before delivery.
- **Workspaces, Teams & Billing**
  - `STARTER` (Free) and `PRO` tiers enforced via atomic SQL quota increments and lazy 30-day cycle reconciliation.
  - Team collaboration with `OWNER`/`MEMBER` roles and email invites, plus prepaid 30-day Pro checkout via Stripe (gated by `PAYMENTS_ENABLED`).

---

## Architecture

The BullMQ worker (`metaWorker`) can run in-process for single-node setups or as a dedicated worker (`npm run worker` with `RUN_WORKER=false` on API instances). Socket.IO uses `@socket.io/redis-adapter` (and `@socket.io/redis-emitter` from standalone workers), rate limiters use Redis, and inbox attachments store in S3/R2 (`S3_BUCKET`) or auth-gated local storage. Every knowledge source (file upload, website crawl respecting `robots.txt`, or Google Sheet) normalizes to plain text before entering a single chunk, batch-embed, and transactional insert pipeline.

```mermaid
flowchart LR
    M["Facebook Messenger"] -->|"POST /webhook"| W["Express Webhook (HMAC-SHA256)"]
    W -->|"Enqueue"| Q["BullMQ (Redis)"]
    Q -->|"Consume"| WK["metaWorker (In-Process)"]
    WK -->|"1. Upsert session & mid"| DB[("PostgreSQL + pgvector")]
    WK -->|"2. Check quota & handoff"| G{"Skip AI?"}
    G -->|"Yes (off / handoff / quota)"| S["Socket.IO Broadcast"]
    G -->|"No"| R["pgvector Cosine Search"]
    R -->|"Context + Last 6 Msgs"| AI["Configured LLM (JSON Reply & Action)"]
    AI -->|"Deliver"| META["Meta Send API"]
    AI -->|"Persist & Emit"| S
    S -->|"Live Cache Patch"| UI["React + TanStack Dashboard"]
```

---

## Tech Stack

| Layer                 | Stack                                                                                                                                            |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Backend**           | Node 20 · TypeScript (ESM) · Express 5 · Prisma 7 · BullMQ · Socket.IO · Nodemailer · Vitest                                                     |
| **Frontend**          | React 18 · TypeScript (strict) · Vite 5 · Tailwind CSS 4 · TanStack Router, Query & Virtual · Socket.IO Client · OGL · Vitest                    |
| **Data & Cache**      | PostgreSQL 16 (`pgvector/pgvector:pg16`, `vector(768)`) · Redis 7                                                                                |
| **AI & Integrations** | Google Gemini (`@google/genai`), OpenAI & compatible endpoints (`openai`), Anthropic (`@anthropic-ai/sdk`) · Meta Graph / Messenger API · Stripe |

---

## Repository Structure

```text
kausap/
├── kausap-backend/
│   ├── src/
│   │   ├── server.ts            # Express routers, Socket.IO, optional worker bootstrap
│   │   ├── worker.ts            # Standalone BullMQ worker entrypoint (RUN_WORKER=false)
│   │   ├── routes/              # auth, documents, chat, pages, inbox, workspace, team, billing, webhooks
│   │   ├── workers/             # metaWorker message pipeline
│   │   ├── queues/              # BullMQ queue and Redis connection
│   │   ├── lib/                 # ai, aiConfig, retrieval, extract, crawl, sheet, safeFetch, handoff, limits, storage, stripe, secrets
│   │   ├── middleware/          # auth, idempotency, rateLimiter
│   │   ├── types/               # Canonical API contract types
│   │   └── __tests__/           # Vitest unit and route tests
│   ├── prisma/                  # Prisma schema and SQL migrations
│   ├── Dockerfile               # dev and non-root prod targets
│   └── docker-compose.yml       # pgvector Postgres, Redis, and dev backend
├── kausap-frontend/
│   └── src/
│       ├── router.tsx           # TanStack Router tree, lazy routes, search validation
│       ├── pages/               # Landing, pricing, auth, dashboard, legal pages
│       ├── components/          # Dashboard tabs, virtualized inbox, settings, OGL landing visuals
│       ├── context/             # Auth, Socket, Theme, Toast, Confirm providers
│       ├── hooks/               # Idempotent mutations, debounce, live Socket.IO updaters
│       ├── lib/                 # apiFetch, Query hooks/keys, optimistic and cache helpers
│       └── types/               # Re-exported API contract types from kausap-backend
├── preview.gif
├── GEMINI.md
├── CLAUDE.md
└── LICENSE
```

---

## Quick Start

### Prerequisites

- **Node.js 20+** and **Docker / Docker Compose**
- A **Google Gemini**, **OpenAI** (or compatible), or **Anthropic** API key (Anthropic chat also needs a Gemini or OpenAI key for `768`-dim embeddings)
- A **Meta App** configured for Facebook Login and Messenger webhooks

### 1. Start the Backend

```bash
cd kausap-backend
cp .env.example .env             # Populate required secrets and keys
docker compose up -d postgres redis
npm install
npx prisma migrate deploy
npm run dev                      # API listening on http://localhost:4000
```

> [!TIP]
> Running `docker compose up` starts Postgres, Redis, and the backend container together (`prisma migrate deploy` + `npm run dev`).

### 2. Start the Frontend

```bash
cd kausap-frontend
cp .env.example .env             # Set VITE_META_APP_ID and VITE_META_CONFIG_ID
npm install
npm run dev                      # Vite dev server on https://localhost:5173
```

The Vite dev server runs over HTTPS with a self-signed certificate (`@vitejs/plugin-basic-ssl`, required by Facebook Login) and proxies `/api` and `/socket.io` to `http://localhost:4000`. Leave `VITE_API_BASE_URL` and `VITE_SOCKET_URL` empty when using the dev proxy.

> **Production deployment:** Because session auth uses an `HttpOnly` `SameSite` cookie, host the frontend and API on the same site (for example `app.example.com` and `api.example.com`, or behind a single reverse proxy).

<details>
<summary>Environment Variables Reference</summary>

#### Backend (`kausap-backend/.env`)

| Variable                                                 | Purpose                                                                                                       |
| -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `DATABASE_URL`, `POSTGRES_*`                             | PostgreSQL connection (`pgvector/pgvector:pg16` image required)                                               |
| `REDIS_HOST`, `REDIS_PORT`, `REDIS_PASSWORD`             | Redis connection for BullMQ and `Idempotency-Key` storage                                                     |
| `JWT_SECRET`                                             | Signs session JWTs (`openssl rand -base64 48`)                                                                |
| `TOKEN_ENCRYPTION_KEY`                                   | AES-GCM key encrypting Facebook Page tokens (`openssl rand -base64 32`)                                       |
| `AI_PROVIDER`, `AI_MODEL`, `AI_API_KEY`, `AI_BASE_URL`   | Chat provider (`gemini`, `openai`, `anthropic`), model override, key, and optional OpenAI-compatible base URL |
| `AI_STARTER_MODEL`, `AI_PRO_MODEL`, `AI_DEMO_MODEL`      | Optional per-tier and demo chat model overrides                                                               |
| `AI_EMBEDDING_*`, `AI_TRANSCRIBE_*`                      | Optional provider/model/key overrides for `768`-dim embeddings and PDF/image transcription                    |
| `GEMINI_API_KEY`, `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`  | Provider API keys (used when `AI_API_KEY` or capability keys are unset)                                       |
| `META_APP_ID`, `META_APP_SECRET`, `META_VERIFY_TOKEN`    | Facebook Login and Messenger webhook verification                                                             |
| `SMTP_*`, `MAIL_FROM`                                    | Verification, password-reset, and login emails (prints to console in dev if unset)                            |
| `FRONTEND_URL`, `ALLOWED_ORIGINS`                        | CORS and cookie origin checks                                                                                 |
| `PAYMENTS_ENABLED`, `STRIPE_*`                           | Pro billing (`PAYMENTS_ENABLED` defaults to `false`)                                                          |
| `RUN_WORKER`, `SOCKET_REDIS_ADAPTER`, `RATE_LIMIT_STORE` | Separate worker toggle, Socket.IO Redis adapter, and Redis rate-limit store                                   |
| `S3_BUCKET`, `S3_REGION`, `S3_ENDPOINT`, `S3_*`          | Optional S3/R2 storage for inbox attachments (falls back to auth-gated local disk)                            |

#### Frontend (`kausap-frontend/.env`)

| Variable                                  | Purpose                                                        |
| ----------------------------------------- | -------------------------------------------------------------- |
| `VITE_META_APP_ID`, `VITE_META_CONFIG_ID` | Facebook Login configuration                                   |
| `VITE_API_BASE_URL`, `VITE_SOCKET_URL`    | Optional API/Socket base URLs (leave empty for the Vite proxy) |

</details>

---

## Development & Testing

```bash
# Backend (inside kausap-backend/)
npx tsc --noEmit                 # Strict typecheck
npm test                         # Vitest suite (21 files, 161 tests)
npm run build && npm start       # Compile and run production build
docker build --target prod .     # Non-root production container

# Frontend (inside kausap-frontend/)
npm run typecheck                # Strict TypeScript check
npm test                         # Vitest suite (5 files, 22 tests)
npm run build                    # Production bundle to dist/
```
