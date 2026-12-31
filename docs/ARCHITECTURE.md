# Architecture — Alumnx AI Labs Assistant (`JobSearchEngine`)

See the editable diagram at [alumnx-fde-architecture.drawio](./alumnx-fde-architecture.drawio).

## 1. Tech Stack & Rationale

| Layer | Choice | Reasoning |
| --- | --- | --- |
| **Monorepo** | **Turborepo (`bun@1.3.4`)** | Clean separation of `apps/web` and `apps/api` with shared `@repo/db` and `@repo/shared` contracts. |
| **Frontend (`apps/web`)** | **Next.js 16 (App Router) + React 19 + TypeScript** | Hosted on **Vercel (`sin1` Singapore)**. Serves WhatsApp-style chat (`/`) and Analytics Dashboard (`/dashboard`). |
| **Backend (`apps/api`)** | **Hono + TypeScript (Node.js `>=24`)** | Dedicated server for agent orchestration, MCP client, PDF/DOCX parsing, and Neon Storage uploads (recommended on **Neon Functions** in `aws-ap-southeast-1` or **Railway** — avoids Render free-tier sleep and Vercel's 4.5 MB body limit). |
| **Database (`packages/db`)** | **PostgreSQL (Neon Lakebase Postgres) + Drizzle ORM** | 100% standard PostgreSQL. Pooled `DATABASE_URL` at runtime; direct `DATABASE_URL_UNPOOLED` for migrations. |
| **KB RAG** | **Lakebase Search (`lakebase_vector` + `lakebase_text`)** | Hybrid vector (cosine ANN) + BM25 search inside PostgreSQL with RRF (`k=60`) — zero extra vector DB service, branches with DB, ACID-consistent with `kb_chunks`, and graceful `tsvector` fallback. |
| **File Storage** | **Neon Object Storage (`private` bucket: `resumes`)** | S3-compatible via `files-sdk/neon`. Branches with PostgreSQL. Raw PDF/DOCX bytes never enter DB tables. |
| **Jobs Integration** | **Alumnx Jobs MCP (`@modelcontextprotocol/sdk`)** | Live server-side calls only from `apps/api`. Allowlist: `search_jobs_by_resume` & `search_jobs_by_keyword`. **`post_job` hard-blocked.** |
| **LLM** | **Google Gemini 3.1 Flash-Lite (`gemini-3.1-flash-lite`) via `@google/genai` + Zod** | Primary model for routing, resume parsing, job reranking, response composition, and AI sentiment evaluation. Embeddings use `gemini-embedding-001` (1024-dim). All calls go through `callGeminiLogged()`. |

## 2. Data Boundaries (Critical Design Decisions)

1. **No synced Jobs catalog table:** Alumnx jobs are always fetched **live** on the server via MCP, filtered/deduplicated/reranked **in memory**, and returned as cards. Only the lightweight display snapshot sent in an assistant reply is saved in `messages.metadata_json` so reopened chats still display prior recommendations.
2. **Never mix candidate resumes into shared KB RAG:**
   - `kb_chunks` holds **only** the public Alumnx Knowledge Base Google Doc.
   - Candidate resumes are stored privately in Neon Object Storage (`resumes/<sessionId>/<uuid>.<ext>`), parsed once, and saved strictly under `resumes` keyed by `session_id` and `conversation_id`.
3. **Never call Alumnx MCP from the browser:** `ALUMNX_MCP_URL` is a personal credential and must live exclusively in server env vars on `apps/api`.
4. **Human Provided > AI Evaluated:** Explicit user clicks (`Happy` / `Neutral` / `Not happy`) set `sentiment_source = 'human_provided'` and are never overwritten by automated sentiment evaluation.

## 3. PostgreSQL Schema Plan (`packages/db/src/schema/`)

1. **`conversations`** — `id`, `session_id`, `title`, `question_category`, `sentiment_label`, `sentiment_source`, `sentiment_confidence`, `total_input_tokens`, `total_output_tokens`, `total_cost_usd`, `created_at`, `updated_at`
2. **`messages`** — `id`, `conversation_id`, `role`, `content`, `metadata_json`, `feedback_label`, `created_at`
3. **`llm_usage_events`** — `id`, `conversation_id`, `message_id`, `stage`, `model`, `input_tokens`, `output_tokens`, `estimated_cost_usd`, `latency_ms`, `created_at`
4. **`resumes`** — `id`, `conversation_id`, `session_id`, `object_key`, `original_filename`, `mime_type`, `size_bytes`, `parsed_profile_json`, `extracted_text`, `created_at`
5. **`kb_chunks`** — `id`, `doc_source`, `section_title`, `content`, `embedding`, `search_vector`, `content_hash`, `created_at`

## 4. End-to-End Request Flows

### Scope 1: KB Chat Turn (`POST /api/chat`)
1. Authenticate/resolve guest `session_id` from signed `httpOnly` cookie.
2. Load recent conversation history from PostgreSQL.
3. Run **`router.ts`** (Gemini 3.1 Flash-Lite + Zod) → classify question category & decide tools (`kb`, `jobs`, or `both`).
4. Run **`rag.ts`** against `kb_chunks` (vector + BM25 hybrid search via RRF `k=60`, relevance gate threshold `0.012`).
5. Run **`composer.ts`** → grounded WhatsApp-style reply (or explicit abstention if answer is not in KB).
6. Every LLM call logs via **`callGeminiLogged()`** into `llm_usage_events` and updates message + conversation rollups.
7. If no human feedback exists yet, run **`sentiment.ts`** to infer sentiment tagged `ai_evaluated`.

### Scope 2: Resume Upload & Ranked Jobs (`POST /api/resumes/upload` + `POST /api/chat`)
1. Validate extension, MIME, magic bytes, and `≤ 4 MB` size limit.
2. Upload raw file to private Neon Object Storage bucket `resumes`.
3. Extract text (`unpdf` for PDF, `mammoth` for DOCX) and extract structured profile JSON via `callGeminiLogged({ stage: "resume_parse" })`.
4. Save metadata + `object_key` + `parsed_profile_json` in `resumes` table (never binary bytes).
5. Call Alumnx Jobs MCP (`search_jobs_by_resume` + targeted `search_jobs_by_keyword`), block `post_job`, deduplicate by portal URL.
6. Run **`reranker.ts`** in memory → `0–100` match score, concise fit reason, skills to highlight, exact portal URL.
7. Return ranked cards to chat & persist reply snapshot inside `messages.metadata_json`.

### Scope 3: Feedback & Analytics (`POST /api/feedback` + `GET /api/analytics`)
- `POST /api/feedback` writes explicit vote (`happy` | `neutral` | `not_happy`) and locks `sentiment_source = 'human_provided'`.
- `GET /api/analytics` aggregates KPIs, question types, sentiment distribution split by `human_provided` vs `ai_evaluated`, token/cost trends, stage breakdown, and conversation-level drilldown directly from PostgreSQL.

## 5. Knowledge Base Chunking Strategy (`ingest-kb.ts`)

- **Structure-aware splitting:** Splits on Markdown (`#`–`####`) and numbered headings (`1. ...` – `6. ...`) first so sections like *About Vijender*, *Programs & Curriculum*, *Projects*, and *FDE Talent Hunt* stay semantically intact.
- **Bounded chunk size with overlap:** Sections exceeding **1,100 chars (~275 tokens)** are split with a **140-char (~35-token) sliding overlap** (step `960`), dropping fragments under `40` chars.
- **Current corpus stats:** `docs/kb/alumnx-kb.txt` (29,774 chars, ~7,444 tokens) produces **40 chunks** averaging **~798 chars (~200 tokens)**.
- **Idempotent ingestion:** Each chunk stores `section_title` + `content` and a SHA-256 `content_hash` for safe `ON CONFLICT DO UPDATE` re-runs.

## 6. Vector Database Choice (`Lakebase Search`)

- **Engine:** **Neon Lakebase Search** (`lakebase_vector` cosine ANN + `lakebase_text` BM25 with `k1=1.2, b=0.75`) directly inside PostgreSQL (`kb_chunks`).
- **Why this choice:**
  1. **Zero extra vendor or network hop:** Keeps chat history, usage logs, resumes metadata, and KB vectors in one Postgres database.
  2. **Hybrid search natively in SQL:** Combines semantic similarity (`<=>`) and exact keyword matching (`<@>`) via Reciprocal Rank Fusion (`k=60`) with a relevance gate (`KB_MIN_RRF_SCORE = 0.012`).
  3. **Branching & ACID consistency:** KB chunks and indexes branch together with Postgres previews and stay consistent on every ingest.
  4. **Graceful degradation:** Falls back to BM25-only and standard PostgreSQL `tsvector` if embeddings or Lakebase indexes are temporarily unavailable.

## 7. Estimated Token Usage & Cost per Query

Official paid-tier pricing used in `packages/shared/src/pricing.ts`:
- **`gemini-3.1-flash-lite`:** `$0.25` / 1M input tokens, `$1.50` / 1M output tokens (incl. thinking tokens)
- **`gemini-embedding-001`:** `$0.15` / 1M input tokens (`$0` output)

| Query Type | Stages Included | Est. Input Tokens | Est. Output Tokens | Est. Cost / Query | Est. / 1,000 Queries |
| --- | --- | ---: | ---: | ---: | ---: |
| **KB-only query** | `intent_route`, `kb_embed`, `answer_gen`, `sentiment_eval` | ~3,175 | ~380 | **~$0.0014** (`$0.001361`) | ~$1.36 |
| **Job-match + KB query** | Adds `job_rerank` over top 15 pre-filtered MCP jobs | ~6,975 | ~880 | **~$0.0031** (`$0.003061`) | ~$3.06 |
| **Resume upload (one-time)** | `resume_parse` (PDF/DOCX text → structured JSON) | ~1,800 | ~250 | **~$0.0008** (`$0.000825`) | ~$0.83 |
| **KB ingestion (one-time)** | `kb_embed` on 40 chunks (~7,444 tokens) | ~7,444 | 0 | **~$0.0011** total | — |

> If a user has already clicked a Human Provided feedback button, `sentiment_eval` is skipped (~225 micro-dollars saved per turn).
