# `apps/api` — Alumnx AI Labs FDE Backend

Production-structured **Hono + TypeScript (Node.js `>=24`)** backend designed to run natively as a **Neon Function** (`export default app`) *and* locally via `@hono/node-server` (`src/server.ts`).

---

## Folder Structure

```text
apps/api/
├── src/
│   ├── index.ts                # Hono app export (CORS, error handler, /health, /health/deep, routes)
│   ├── server.ts               # Local Node.js / Bun HTTP server runner
│   ├── routes/
│   │   ├── conversations.ts    # GET/POST/DELETE sessions, message history, Realtime live queries
│   │   ├── chat.ts             # Multi-turn agent turn (route -> RAG -> MCP -> rerank -> compose -> eval)
│   │   ├── resumes.ts          # PDF/DOCX upload -> Neon Storage -> parse, presigned GET, delete
│   │   ├── feedback.ts         # Explicit human vote (Happy | Neutral | Not happy)
│   │   └── analytics.ts        # Scope 3 KPIs, categories, Human vs AI sentiment, token/cost trends
│   ├── lib/
│   │   ├── env.ts              # Typed env helpers & secret-free status reporter
│   │   ├── session.ts          # HMAC-SHA256 signed httpOnly guest cookie
│   │   ├── storage.ts          # Neon Object Storage (`files-sdk/neon`), magic bytes + <=4 MB checks
│   │   ├── realtime.ts         # Neon Realtime query sealing (session-scoped, drizzleAdapter)
│   │   ├── mcp/
│   │   │   └── alumnxJobs.ts   # Streamable HTTP MCP client (strict 2-tool allowlist)
│   │   └── ai/
│   │       ├── gemini.ts       # Unified callGeminiLogged() & embedTextsLogged() telemetry wrapper
│   │       ├── router.ts       # Intent & 5-category question classifier
│   │       ├── rag.ts          # Lakebase Search hybrid Vector + BM25 RRF retrieval + abstention gate
│   │       ├── resume.ts       # unpdf / mammoth text extraction + structured JSON profile
│   │       ├── reranker.ts     # In-memory pre-score + Gemini reranking (URL-integrity guarded)
│   │       ├── composer.ts     # Grounded WhatsApp-style composer (abstain if missing from KB)
│   │       └── sentiment.ts    # AI sentiment evaluator (never overwrites human_provided)
│   └── scripts/
│       └── ingest-kb.ts        # Offline Alumnx KB Google Doc ingestion into `kb_chunks`
├── .env.example                # Required server-side env variables (never commit real values)
├── package.json
└── tsconfig.json
```

---

## Requirements & Strict Rules (From Participant Guide)

| Area | Rule / Invariant | Enforced Where |
| --- | --- | --- |
| **KB Grounding (Scope 1)** | Answer strictly from the Alumnx KB Google Doc. Explicitly abstain if missing. | `lib/ai/rag.ts`, `lib/ai/composer.ts` |
| **Cross-Session Memory (Scope 1)** | Persist conversations & messages across browser sessions. | `packages/db`, `lib/session.ts`, `routes/conversations.ts` |
| **Token & Cost Tracking (Scope 1 & 3)** | Track input, output, stage-wise tokens & estimated USD cost at query & conversation levels. | `lib/ai/gemini.ts` (`callGeminiLogged`), `llm_usage_events` |
| **Resume Privacy (Scope 2 & Security)** | PDF/DOCX only (`<= 4 MB`), magic bytes checked, private Neon Object Storage bucket, never in Postgres bytes, **never in shared `kb_chunks`**. Test with own/synthetic resumes only. | `lib/storage.ts`, `routes/resumes.ts`, `packages/db/src/schema/resumes.ts` |
| **Alumnx Jobs MCP (Scope 2 & Rules)** | Live server-side calls only (`ALUMNX_MCP_URL` never exposed to browser). Allowlist: `search_jobs_by_keyword`, `search_jobs_by_resume`. **`post_job` is HARD-BLOCKED.** | `lib/mcp/alumnxJobs.ts` |
| **No Raw MCP Dump (Scope 2)** | Deduplicate, filter, and rerank jobs in memory with match scores, fit reasons & highlight skills. Exact portal URL preserved. **No synced jobs catalog table.** | `lib/ai/reranker.ts` |
| **Human vs AI Sentiment (Scope 3)** | Clearly differentiate `human_provided` vs `ai_evaluated`. **Human votes are NEVER overwritten by AI.** | `routes/feedback.ts`, `lib/ai/sentiment.ts`, `routes/analytics.ts` |
| **PostgreSQL Connections** | Pooled `DATABASE_URL` (`-pooler`) for runtime; direct `DATABASE_URL_UNPOOLED` for migrations. | `packages/db/src/index.ts`, `packages/db/drizzle.config.ts` |

---

## Deployed Neon Backend (`production` / `aws-us-east-2`)
- **Project:** `alumnx` (`divine-mouse-20214888`), branch `production` (`br-morning-fire-bn6zbfen`)
- **Function URL (`api`):** `https://br-morning-fire-bn6zbfen-api.compute.c-10.us-east-2.aws.neon.tech/`
- **Private Storage Bucket:** `resumes`
- **Services Enabled:** Lakebase Postgres (+ `lakebase_vector` & `lakebase_text`), Object Storage, Functions, AI Gateway, Realtime

## Commands

```sh
# From repository root (d:\automation_project\JobSearchEngine)
bun run check-types --filter=@repo/shared --filter=@repo/db --filter=api
bun run dev --filter=api            # Local server on http://localhost:3001
bun --cwd packages/db run db:push   # Apply schema (uses DATABASE_URL_UNPOOLED)
bun --cwd apps/api run ingest:kb ./path-to-kb.md
```
