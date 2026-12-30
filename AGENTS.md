<!-- BEGIN:turborepo-agent-rules -->

# This is NOT the Turborepo you know

Turborepo configuration, task behavior, and CLI commands can vary between installed versions and may differ from your training data. Resolve the `turbo` package from this file's directory or relevant workspace; in monorepos, it may not be visible from the repository root. For example, run `node -p "require.resolve('turbo/package.json')"` from a workspace that depends on `turbo`.

Read `docs/README.md` inside that installed package first, then read the relevant pages from its `docs/` directory before changing Turborepo configuration or commands. Heed deprecation notices. These bundled docs match the installed package version and are available without network access.

This block is written and re-added by `turbo` before repository-scoped commands when an AI agent is detected. In the Turborepo source repository, its template is defined in `crates/turborepo-cli/src/cli/agent_guidance.rs`. Removing the managed block while updates are enabled means a later qualifying invocation will add it again. Set `"agentGuidance": true` in the root `turbo.json` or `turbo.jsonc` to opt in; this does not remove an existing block. Keep the block committed with your work to avoid an uncommitted change on the next agent invocation.
<!-- END:turborepo-agent-rules -->

# AGENTS.md — Alumnx AI Labs | AI FDE Talent Hunt (`JobSearchEngine`)

## 1. Mission & Product Context

This Turborepo implements the **Alumnx AI Labs Assistant** for the **AI FDE Talent Hunt** (solo participation, Forward Deployed Engineer mindset — treat Alumnx AI Labs as the customer).

A **smaller product that works reliably end-to-end** beats a larger broken one.

### Key Milestones (IST)
- **Agent Architecture form (flowchart):** By **2 January 2027** (unlocks Gemini API credits)
- **Final Deliverables submission:** **Sunday, 3 January 2027, 23:59:59 IST**
  1. Deployed application URL (+ test login if needed)
  2. GitHub repository URL with runnable `README.md`
  3. 2–3 minute explanation video

### Evaluation Rubric (100 Points)
| Area | What Evaluators Check | Points |
| --- | --- | --- |
| Working product | Must-have features work start-to-finish on the live link | 30 |
| Answer & job-match quality | Grounded in Knowledge Base; jobs genuinely fit the resume | 25 |
| Technical decisions | Sensible design, readable code, clear reasoning | 20 |
| Architecture, video & explanation | Customer problem understood; clear, simple explanation | 15 |
| Cost & security | Token costs tracked; API keys, MCP link & resumes handled safely | 10 |

---

## 2. Package Manager & Runtime Conventions

- **Package manager:** `bun@1.3.4` (`bun.lock`, declared in root `package.json` `devEngines`).
- **Node.js:** `>=24`
- **Monorepo orchestrator:** `turbo@^2.11.18`
- **Language:** TypeScript `7.1.2` (`strict: true`, `noUncheckedIndexedAccess: true` via `@repo/typescript-config`).
- **Before changing `turbo.json` or Turbo CLI flags:** read `docs/README.md` inside the installed `turbo` package first (per the managed block above).

---

## 3. Repository Structure

```text
JobSearchEngine/
├── AGENTS.md                           # This guide (keep the managed Turborepo block!)
├── README.md                           # Human setup, architecture summary & run instructions
├── neon.ts                             # Neon IaC config plan (private "resumes" Object Storage bucket)
├── .env.example                        # Root env variable reference (no real secrets)
├── docs/
│   ├── REQUIREMENTS.md                 # Full extracted spec from the Participant Guide PDF
│   ├── ARCHITECTURE.md                 # Layered architecture, agent pipeline & deployment plan
│   └── alumnx-fde-architecture.drawio  # Editable architecture flowchart for the Jan 2 form
├── apps/
│   ├── web/                            # Next.js 16 (App Router, React 19) — Vercel (sin1)
│   │   ├── app/
│   │   │   ├── (chat)/                 # Route notes for WhatsApp-style chat UI (/)
│   │   │   └── dashboard/              # Route notes for Analytics Dashboard (/dashboard)
│   │   └── .env.example                # Web-safe env vars ONLY (NEXT_PUBLIC_API_URL)
│   ├── api/                            # Backend API workspace (Hono + TypeScript, Node.js)
│   │   ├── .env.example                # Server-only secrets template
│   │   └── src/
│   │       ├── index.ts                # API server entrypoint stub
│   │       ├── routes/                 # conversations, chat, resumes, feedback, analytics
│   │       ├── lib/
│   │       │   ├── ai/                 # gemini, router, rag, resume, reranker, composer, sentiment
│   │       │   ├── mcp/                # alumnxJobs (strict 2-tool allowlist, post_job blocked)
│   │       │   └── storage.ts          # Neon Object Storage private bucket wrapper
│   │       └── scripts/
│   │           └── ingest-kb.ts        # Offline Alumnx KB Google Doc ingestion stub
│   └── docs/                           # Default create-turbo app (unused starter; safe to remove later)
└── packages/
    ├── db/                             # @repo/db — PostgreSQL (Neon Lakebase) + Drizzle ORM
    │   ├── drizzle.config.ts           # Migrations use DIRECT (unpooled) URL
    │   └── src/
    │       ├── index.ts                # DB client stub (pooled runtime URL)
    │       └── schema/                 # conversations, messages, llm-usage-events, resumes, kb-chunks
    ├── shared/                         # @repo/shared — Constants, pricing map, DTO types
    │   └── src/
    │       ├── constants.ts            # Categories, sentiment, feedback source, MCP allowlist, limits
    │       ├── pricing.ts              # Central Gemini model pricing map (USD per 1M tokens)
    │       └── types.ts                # Shared contracts between apps/web and apps/api
    ├── ui/                             # @repo/ui — Shared React components (from starter)
    ├── eslint-config/                  # @repo/eslint-config — Shared ESLint configs
    └── typescript-config/              # @repo/typescript-config — Shared TS configs
```

---

## 4. Must-Have Scopes & How the Agent Works

### Scope 1 — Knowledge-Based Conversational Agent (`/`, `apps/api/src/lib/ai/`)
- **Primary source:** Alumnx AI Labs Knowledge Base Google Doc (founders, courses/programs, cohorts, cohort success stories, organizational info).
- **RAG engine:** **Lakebase Search** (`lakebase_vector` + `lakebase_text` BM25 hybrid search) inside PostgreSQL table `kb_chunks`.
- **Strict abstention gate:** If retrieved chunk scores fall below the relevance threshold (or do not contain the answer), the composer **explicitly states the answer is not in the Knowledge Base**. Never fabricate facts.
- **Session memory:** Conversations and messages persist in PostgreSQL across reloads and sessions via a signed `httpOnly` session cookie (no signup barrier for evaluators).
- **Stage-wise token & cost tracking:** **Every** Gemini API call MUST flow through `callGeminiLogged()` (`apps/api/src/lib/ai/gemini.ts`). It logs:
  - `stage` (`intent_route` | `kb_embed` | `resume_parse` | `job_rerank` | `answer_gen` | `sentiment_eval`)
  - `model`, `input_tokens`, `output_tokens`, `estimated_cost_usd`, `latency_ms`
  - Rollups are exposed at **both query level (`message_id`) and conversation level (`conversation_id`)**.

### Scope 2 — Resume Analysis & Job Recommendations (`apps/api/src/routes/resumes.ts`, `apps/api/src/lib/mcp/`)
- **Supported uploads:** PDF and Word (`.docx`) directly inside the chat interface (`≤ 4 MB` validated by extension, MIME, and magic bytes).
- **Storage:** Raw files live in **Neon Object Storage** (`private` bucket `resumes`, key format `resumes/<sessionId>/<uuid>.<pdf|docx>`). **Never** store raw binary PDFs inside PostgreSQL and **never** expose them in a `public_read` bucket. Provide short-lived presigned GET URLs and a **Delete Resume** endpoint.
- **Privacy separation:** **NEVER** ingest candidate resumes into the shared `kb_chunks` RAG table. Store only the extracted text + structured profile JSON (`skills`, `experienceYears`, `roles`, `domains`, `education`, `locations`) in the `resumes` table scoped to `session_id` and `conversation_id`.
- **Live MCP integration (server-side only):**
  - `apps/api/src/lib/mcp/alumnxJobs.ts` connects to `process.env.ALUMNX_MCP_URL` via `@modelcontextprotocol/sdk`.
  - **NEVER** call the Alumnx MCP server from `apps/web` browser code (leaks personal token in DevTools!).
  - **Tool Allowlist:** `search_jobs_by_resume` and `search_jobs_by_keyword` **ONLY**.
  - **FORBIDDEN TOOL:** `post_job` creates real submissions on the live portal — it MUST remain hard-blocked in code.
- **No stored jobs catalog:** Do NOT create a synced `jobs` database table. Fetch live via MCP, deduplicate by URL, and **filter/rerank in memory** (`0–100` match score, concise fit explanation, skills to highlight, exact portal URL). Save only the tiny display snapshot inside `messages.metadata_json` so returning users still see past recommendations.
- **Why rerank?** The Participant Guide warns that returning raw `search_jobs_by_resume` results unchanged earns only basic marks.

### Scope 3 — Analytics Dashboard, User Feedback & Sentiment (`/dashboard`, `apps/api/src/routes/analytics.ts`)
- Displays:
  1. Question categories (`Programs & Courses`, `Job Opportunities`, `Admission & Cohorts`, `Career Guidance`, `Others`)
  2. Sentiment distribution (`Happy`, `Neutral`, `Not happy`)
  3. Feedback source split — **MUST clearly differentiate**:
     - **`Human Provided`** — explicitly clicked by the user (`POST /api/feedback`)
     - **`AI Evaluated`** — inferred by the agent from conversation context when no human vote exists
  4. Token consumption & estimated cost trend + stage-wise breakdown
  5. Conversation-level analytics & drilldown
- **Non-negotiable invariant:** **`Human Provided` ALWAYS takes priority over `AI Evaluated`.** Never overwrite a human vote with AI sentiment.
- **Serverless safety:** When running on serverless runtimes, never drop unawaited promises — await fast Flash sentiment calls or schedule via framework background hooks.

---

## 5. Non-Negotiable Security & Data Rules

1. **Secrets in env vars only:** `DATABASE_URL`, `DATABASE_URL_UNPOOLED`, `GEMINI_API_KEY`, `ALUMNX_MCP_URL`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_ENDPOINT_URL_S3`, `SESSION_SECRET` must NEVER appear in code, client bundles, GitHub, logs, or the demo video.
2. **Never call `post_job`.** Enforce allowlist checks inside `apps/api/src/lib/mcp/alumnxJobs.ts` before invoking any MCP tool.
3. **Resumes:** Test only with your own or a synthetic/mock resume. Never commit real resumes to git.
4. **PostgreSQL connection rule:**
   - Runtime (`apps/api`): **pooled** `DATABASE_URL` (`-pooler`).
   - Migrations (`packages/db/drizzle.config.ts`): **direct** `DATABASE_URL_UNPOOLED` (NO `-pooler`).
5. **Region alignment:** Provisioned Neon project (`alumnx` / `divine-mouse-20214888`, branch `production`) runs in **`aws-us-east-2`** (supports Lakebase Postgres, Lakebase Search, Object Storage, AI Gateway, Functions, and Realtime).
6. **Zero unlogged LLM calls:** Do not invoke `@google/genai` directly outside `apps/api/src/lib/ai/gemini.ts`.
7. **KB grounding:** Do not add dummy/fabricated Alumnx program facts to system prompts or UI responses. Dummy facts in the Participant Guide screenshots are visual references only.

---

## 6. Agent Implementation Order (After Initialization)

When moving from this initialized skeleton to implementation, build in this order:
1. Install dependencies per workspace (`bun add ...`) for `@repo/shared`, `@repo/db`, `apps/api`, and `apps/web`.
2. Provision Neon (`aws-ap-southeast-1`), declare the private `resumes` bucket in `neon.ts`, deploy, and pull env vars locally.
3. Implement Drizzle schema & run migrations (`DATABASE_URL_UNPOOLED`) in `packages/db`.
4. Implement `ingest-kb.ts` to chunk/embed the Alumnx KB Google Doc into `kb_chunks`.
5. Build `apps/api/src/lib/ai/gemini.ts` (`callGeminiLogged`), router, hybrid RAG + abstention gate, and `POST /api/chat` (Scope 1).
6. Build `storage.ts`, resume parsing (`unpdf`/`mammoth`), MCP allowlisted client, and in-memory reranker (Scope 2).
7. Build `POST /api/feedback`, AI sentiment evaluator, and `GET /api/analytics` (Scope 3).
8. Build `apps/web` WhatsApp chat UI (`/`) and Analytics Dashboard (`/dashboard`), keeping `Human Provided` vs `AI Evaluated` unmistakably distinct.
9. Test end-to-end on the deployed live link, verify zero secrets in git/video, update `README.md` with exact run commands, record the 2–3 min video, and submit.

---

## 7. Notes on Starter Files

- `apps/docs/` is the untouched `create-turbo` starter Next.js app.
- `.turbo-clone-temp/` (if present in the root) is a leftover temporary directory from Turborepo scaffolding and is ignored by `.gitignore`; you can delete it safely anytime.
- Reference docs for this project live under `docs/` (`REQUIREMENTS.md`, `ARCHITECTURE.md`, `alumnx-fde-architecture.drawio`).
