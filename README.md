# JobSearchEngine — Alumnx AI Labs | AI FDE Talent Hunt

A Turborepo monorepo for the **Alumnx AI Labs Assistant** — a WhatsApp-style AI conversational agent with Knowledge Base RAG, private PDF/DOCX resume analysis, live Alumnx Jobs MCP matching & reranking, stage-wise token/cost tracking, and an analytics dashboard separating **`Human Provided`** vs **`AI Evaluated`** sentiment.

> **Status:** Initialized project skeleton (`apps/`, `packages/`, `docs/`, `AGENTS.md`, `neon.ts`, `.env.example`). Feature implementation comes next.

## Key Documents
- [AGENTS.md](./AGENTS.md) — Full agent rules, architecture invariants, security guardrails & build order
- [docs/REQUIREMENTS.md](./docs/REQUIREMENTS.md) — Extracted requirements, rubric & deadlines from the Participant Guide
- [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md) — System architecture, data boundaries, PostgreSQL schema & flows
- [docs/alumnx-fde-architecture.drawio](./docs/alumnx-fde-architecture.drawio) — Editable flowchart for the 2 January architecture submission

## Monorepo Layout
- `apps/web` — Next.js 16 (App Router, React 19, TypeScript) → Vercel (`sin1`)
  - `/` — WhatsApp-style chat UI (Scope 1 & Scope 2)
  - `/dashboard` — Agent Analytics, Sentiment & Cost Dashboard (Scope 3)
- `apps/api` — Backend API workspace (Hono + TypeScript, Node.js `>=24`) → Neon Functions or Railway
  - Routes: `/api/conversations`, `/api/chat`, `/api/resumes`, `/api/feedback`, `/api/analytics`
  - Modules: `lib/ai/*` (router, hybrid RAG, resume analyzer, reranker, composer, sentiment, `callGeminiLogged`), `lib/mcp/alumnxJobs.ts` (allowlist only, `post_job` hard-blocked), `lib/storage.ts`
- `packages/db` (`@repo/db`) — PostgreSQL (Neon Lakebase Postgres) + Drizzle ORM schema & migrations plan
- `packages/shared` (`@repo/shared`) — Shared constants, Gemini pricing map & TypeScript DTO types
- `packages/ui`, `packages/eslint-config`, `packages/typescript-config` — Starter shared packages
- `apps/docs` — Default `create-turbo` starter app (unused; safe to remove later)

## Local Setup (Once Dependencies Are Wired)
1. **Runtime:** Node.js `>=24` and `bun@1.3.4`.
2. **Environment variables:** Copy `.env.example` values into `apps/api/.env.local` and `apps/web/.env.local` (never commit real keys or your personal `ALUMNX_MCP_URL`).
3. **Neon Backend (`aws-ap-southeast-1`):** Provision Lakebase Postgres + private Object Storage bucket `resumes` declared in `neon.ts`.
4. **Commands:**
   ```sh
   bun install
   bun run dev
   bun run check-types
   bun run build
   ```

## Critical Guardrails
- **Never call `post_job`** on the Alumnx Jobs MCP server (creates real submissions).
- **Never expose `ALUMNX_MCP_URL` or `GEMINI_API_KEY`** in `apps/web` or GitHub.
- **Never store raw PDF/DOCX bytes in PostgreSQL** or mix candidate resumes into shared `kb_chunks` RAG.
- **`Human Provided` feedback always overrides `AI Evaluated` sentiment.**
