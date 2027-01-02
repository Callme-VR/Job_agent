<p align="center">
  <img src="./docs/images/readme-hero.svg" alt="Alumnx AI Labs Assistant" width="100%" />
</p>

<p align="center">
  <a href="https://github.com/Callme-VR/Job_agent">
    <img src="https://img.shields.io/badge/GitHub-Callme--VR%2FJob__agent-0f172a?style=flat-square&logo=github" alt="GitHub Repository" />
  </a>
  <a href="https://br-morning-fire-bn6zbfen-api.compute.c-10.us-east-2.aws.neon.tech/health/deep">
    <img src="https://img.shields.io/badge/Backend-Neon%20Functions%20Live-10b981?style=flat-square" alt="Neon Functions Backend" />
  </a>
  <img src="https://img.shields.io/badge/LLM-Gemini%203.1%20Flash--Lite-f59e0b?style=flat-square" alt="Gemini 3.1 Flash-Lite" />
  <img src="https://img.shields.io/badge/Next.js-16%20(App%20Router)-111827?style=flat-square&logo=nextdotjs" alt="Next.js 16" />
  <img src="https://img.shields.io/badge/Runtime-Bun%201.3.4%20%7C%20Node%2024-334155?style=flat-square" alt="Bun and Node 24" />
</p>

A full-stack conversational AI assistant built for the **Alumnx AI Labs FDE Talent Hunt**. It answers questions strictly from the Alumnx Knowledge Base using hybrid vector + BM25 search with an abstention gate, analyzes uploaded PDF/DOCX resumes privately, matches candidates against live Alumnx Jobs via MCP with in-memory reranking, and tracks stage-wise token usage, costs, and sentiment (`Human Provided` vs `AI Evaluated`) in an analytics dashboard.

---

## Live Links & Docs

| Resource | Link |
| --- | --- |
| **GitHub Repository** | https://github.com/Callme-VR/Job_agent |
| **Deployed Backend API (Neon Functions)** | https://br-morning-fire-bn6zbfen-api.compute.c-10.us-east-2.aws.neon.tech |
| **Backend Health Check** | https://br-morning-fire-bn6zbfen-api.compute.c-10.us-east-2.aws.neon.tech/health/deep |
| **Frontend (Vercel)** | Deploy from `apps/web` using [DEPLOYMENT.md](./DEPLOYMENT.md) |
| **Architecture Guide** | [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md) |
| **Editable Flowchart** | [docs/alumnx-fde-architecture.drawio](./docs/alumnx-fde-architecture.drawio) |
| **Deployment Runbook** | [DEPLOYMENT.md](./DEPLOYMENT.md) |

---

## Application Showcase

<p align="center">
  <img src="./docs/images/app-showcase.png" alt="Alumnx AI Labs Assistant chat interface showing responsive sidebar, ranked job recommendation card with color-coded match score, distinct company name, and clear prompt composer" width="100%" />
</p>

*Chat workspace (`/`) featuring a collapsible responsive `shadcn/ui` sidebar, live conversation history, ranked job cards with color-coded match score tiers and distinct company styling, and a clear prompt composer with resume attachment.*

---

## Core Features

### Scope 1: Grounded Knowledge Base Chat (`/`)
- **Hybrid RAG with relevance gate:** Combines `lakebase_vector` (cosine ANN) and `lakebase_text` (BM25) inside PostgreSQL using Reciprocal Rank Fusion (`k = 60`, threshold `KB_MIN_RRF_SCORE = 0.012`).
- **Strict abstention:** When the answer is not present in the retrieved Knowledge Base chunks, the assistant explicitly abstains instead of fabricating facts.
- **Persistent session memory:** Conversations survive page reloads via a signed `httpOnly` cookie (`alumnx_session`) with no signup barrier.
- **Minimal chat UI:** Keeps the conversation screen clean and distraction-free (dates, token counts, and API costs are hidden in chat while logged and surfaced on `/dashboard`).

### Scope 2: Private Resume Analysis & Live Job Matching
- **PDF and DOCX uploads (`<= 4 MB`):** Validated by extension, MIME type, and magic bytes. Raw files live exclusively in a **private Neon Object Storage** bucket (`resumes/<sessionId>/<uuid>.<ext>`), never in Postgres tables or the shared KB RAG index.
- **Short-lived download & delete:** Presigned GET URLs and full deletion from both Object Storage and Postgres.
- **Server-side MCP client (allowlist only):** Queries Alumnx Jobs live via `@modelcontextprotocol/sdk` using only `search_jobs_by_resume` and `search_jobs_by_keyword`. **`post_job` is hard-blocked.**
- **In-memory reranking (no stored jobs table):** Deduplicates by URL, pre-scores deterministically, and reranks the top 15 live jobs with `gemini-3.1-flash-lite` (`0-100` match score, fit reason, highlight skills, exact portal link).
- **Clear job cards:** Company names stand out in blue; match score badges are color-coded (`>= 75%` green, `50-74%` amber, `< 50%` rose).

### Scope 3: Feedback, Sentiment & Analytics Dashboard (`/dashboard`)
- **Explicit user feedback:** `Happy`, `Neutral`, and `Not happy` buttons under every assistant reply lock `sentiment_source = "human_provided"`.
- **Independent AI evaluation:** When no human vote exists, `waitUntil()` runs an async sentiment pass tagged `ai_evaluated` with an atomic SQL guard (`IS DISTINCT FROM 'human_provided'`) so AI never overwrites human feedback.
- **Full telemetry:** Every LLM and embedding call flows through `callGeminiLogged()` into `llm_usage_events`, powering KPIs, question categories, sentiment distribution, daily token/cost trends, stage-wise breakdowns, and conversation drilldowns.

---

## Architecture

```mermaid
flowchart LR
  U["Browser (Chat / & Analytics /dashboard)"] --> P["Next.js 16 Server Proxy (/api/*)"]
  P --> A["Hono API on Neon Functions (apps/api)"]
  A --> R["Intent Router (gemini-3.1-flash-lite)"]
  R --> RAG["Hybrid RAG (Lakebase Search RRF k=60)"]
  R --> MCP["MCP Client (Allowlist Only; post_job Blocked)"]
  A --> RS["Private Neon Object Storage (resumes)"]
  A --> DB["Lakebase Postgres (Drizzle ORM)"]
  A --> LLM["Alumnx Gemini Proxy (3.1 Flash-Lite + Embed 001)"]
  MCP --> JM["Alumnx Jobs MCP Server"]
```

---

## Tech Stack

| Layer | Technology |
| --- | --- |
| **Monorepo** | Turborepo + `bun@1.3.4` (`Node.js >= 24`) |
| **Frontend (`apps/web`)** | Next.js 16 (App Router), React 19, Tailwind CSS v4, `shadcn/ui` (Base UI `base-rhea`), Recharts |
| **Backend (`apps/api`)** | Hono + TypeScript on Neon Functions (`aws-us-east-2`) |
| **Database (`packages/db`)** | Neon Lakebase Postgres + Drizzle ORM (`DATABASE_URL` pooled, `DATABASE_URL_UNPOOLED` migrations) |
| **Vector + Keyword Search** | Neon Lakebase Search (`lakebase_vector` + `lakebase_text` BM25) |
| **File Storage** | Neon Object Storage (private bucket `resumes` via `files-sdk/neon`) |
| **LLM & Embeddings** | Google Gemini SDK (`@google/genai`) with `gemini-3.1-flash-lite` (fallback `gemini-3.5-flash-lite`) + `gemini-embedding-001` (1024-dim, batched up to 100/call) |
| **Jobs Integration** | Alumnx Jobs MCP (`@modelcontextprotocol/sdk`) |

---

## Project Structure

```text
JobSearchEngine/
├── apps/
│   ├── web/                    # Next.js 16 frontend (/, /dashboard, /api/* proxy)
│   └── api/                    # Hono API backend (routes, lib/ai, lib/mcp, scripts)
├── packages/
│   ├── db/                     # Drizzle schema + Lakebase Search SQL setup
│   └── shared/                 # Constants, Zod schemas, Gemini pricing map, types
├── docs/
│   ├── ARCHITECTURE.md         # Chunking, vector DB rationale, token/cost breakdown
│   ├── REQUIREMENTS.md         # Participant Guide summary
│   ├── alumnx-fde-architecture.drawio
│   ├── kb/alumnx-kb.txt        # Public Alumnx Knowledge Base source
│   └── images/                 # README banner & showcase screenshot
├── neon.ts                     # Neon IaC (buckets.resumes, functions.api, realtime)
├── DEPLOYMENT.md               # Step-by-step Neon + Vercel runbook
└── .env.example                # Root environment variable template
```

---

## Running Locally

### Prerequisites
- **Node.js** `>= 24`
- **Bun** `1.3.4`
- A **Neon** project (Postgres + Lakebase Search + Object Storage)
- Your **Alumnx FDE Talent Hunt Gemini key** and **personal Alumnx MCP URL**

### 1. Install dependencies
```powershell
git clone https://github.com/Callme-VR/Job_agent.git
cd Job_agent
bun install
```

### 2. Configure environment variables
Copy `.env.example` to `.env.local` at the repository root and fill in your values (never commit `.env.local`):

```env
DATABASE_URL=postgresql://USER:PASSWORD@HOST-pooler.REGION.aws.neon.tech/neondb?sslmode=require
DATABASE_URL_UNPOOLED=postgresql://USER:PASSWORD@HOST.REGION.aws.neon.tech/neondb?sslmode=require

GEMINI_FDE_TALENT_HUNT_KEY=<your-fde-talent-hunt-key>
GEMINI_BASE_URL=https://fde-talent-hunt-geminikeys.onrender.com
GEMINI_FAST_MODEL=gemini-3.1-flash-lite
GEMINI_SYNTH_MODEL=gemini-3.1-flash-lite
GEMINI_FALLBACK_MODEL=gemini-3.5-flash-lite
EMBEDDING_MODEL=gemini-embedding-001
EMBEDDING_DIMENSIONS=1024

ALUMNX_MCP_URL=<your-personal-mcp-url-from-alumnx.com/jobs>
SESSION_SECRET=<random-32-byte-hex-secret>
ALLOWED_WEB_ORIGIN=http://localhost:3000
```

In `apps/web/.env.local`, set only the server-side proxy target:

```env
API_BASE_URL=http://localhost:3001
# Or point directly to your deployed Neon Function:
# API_BASE_URL=https://br-morning-fire-bn6zbfen-api.compute.c-10.us-east-2.aws.neon.tech
```

### 3. Push schema, enable search & ingest Knowledge Base
```powershell
Push-Location packages/db
bun --env-file=../../.env.local run db:push
Pop-Location

psql "$env:DATABASE_URL_UNPOOLED" -f packages/db/scripts/setup-search.sql
bun --env-file=.env.local apps/api/src/scripts/ingest-kb.ts docs/kb/alumnx-kb.txt
```

### 4. Start API and frontend
```powershell
# Terminal 1: Hono API (http://localhost:3001)
bun run --filter api dev

# Terminal 2: Next.js frontend (http://localhost:3000)
bun run --filter web dev
```

### 5. Useful commands
```powershell
# Typecheck, lint, and build
bun run --filter @repo/shared check-types
bun run --filter api check-types
bun run --filter web check-types
bun run --filter web lint
bun run --filter web build

# Run LLM-as-a-Judge eval suite against live API
$env:EVAL_API_BASE_URL = "https://br-morning-fire-bn6zbfen-api.compute.c-10.us-east-2.aws.neon.tech"
bun --env-file=.env.local apps/api/src/scripts/eval-agent.ts

# Check remaining FDE Talent Hunt Gemini proxy budget
curl.exe https://fde-talent-hunt-geminikeys.onrender.com/v1/usage -H "Authorization: Bearer YOUR_KEY"
```

---

## API Routes (`apps/api`)

| Method & Path | Purpose |
| --- | --- |
| `GET /health` · `GET /health/deep` | Liveness and service readiness (Postgres, Storage, MCP allowlist, Gemini, Realtime) |
| `GET /api/conversations` · `POST /api/conversations` | List or create session-scoped conversations |
| `GET /api/conversations/:id` · `DELETE /api/conversations/:id` | Fetch message history + usage events, or delete a conversation |
| `POST /api/chat` | Intent routing, hybrid KB search, live MCP job matching + reranking, grounded reply, async sentiment |
| `POST /api/resumes/upload` | Validate & upload PDF/DOCX to private storage, parse profile JSON |
| `GET /api/resumes/:id` · `DELETE /api/resumes/:id` | Return short-lived presigned download URL or delete resume |
| `POST /api/feedback` | Save explicit `Human Provided` vote (`happy`, `neutral`, `not_happy`) |
| `GET /api/analytics` | Aggregate KPIs, categories, sentiment source split, cost trend, stage usage |

---

## Security & Cost Notes

- **Zero browser secrets:** `GEMINI_FDE_TALENT_HUNT_KEY`, `GEMINI_BASE_URL`, `ALUMNX_MCP_URL`, `DATABASE_URL`, `AWS_SECRET_ACCESS_KEY`, and `SESSION_SECRET` live only in server env vars on Neon Functions.
- **No `post_job` calls:** Hard-blocked inside `apps/api/src/lib/mcp/alumnxJobs.ts`.
- **Resume privacy:** Candidate resumes are never inserted into the shared `kb_chunks` RAG table. Test only with synthetic or your own resume (requests through the Alumnx proxy are logged for organizers).
- **Proxy safety limits:** Requests are trimmed under `180 KB` (`200 KB` proxy cap), `maxOutputTokens` is capped at `4096`, `gemini-embedding-001` calls batch up to 100 chunks per request (`30 RPM` cap), and `502` responses retry/fall back to `gemini-3.5-flash-lite`.
- **Estimated cost (`gemini-3.1-flash-lite` at `$0.25 / $1.50` per 1M):** `~$0.0014` per KB-only query (~3,175 in / ~380 out) and `~$0.0031` per job-match query (~6,975 in / ~880 out). See [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md) for the full stage-wise breakdown.

---

## Deployment

See [DEPLOYMENT.md](./DEPLOYMENT.md) for the complete Neon Functions + Vercel monorepo setup (`Root Directory: apps/web`, `Install Command: cd ../.. && bun install`, `Build Command: cd ../.. && bunx turbo run build --filter=web`, `Node.js 24.x`, `API_BASE_URL` env var, and `ALLOWED_WEB_ORIGIN` CORS lock).
