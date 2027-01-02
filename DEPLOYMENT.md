# Deployment Guide: Alumnx AI Labs Assistant (`JobSearchEngine`)

Step-by-step instructions to deploy the full application so every feature works end-to-end:

- **Frontend (`apps/web`)**: Next.js 16 (App Router) on **Vercel** inside a Bun + Turborepo monorepo.
- **Backend (`apps/api`)**: Hono API on **Neon Functions** (`aws-us-east-2`), deployed via `neon.ts`.
- **Data & Files**: **Neon Lakebase Postgres** (with Lakebase Search hybrid vector + BM25) and private **Neon Object Storage** bucket `resumes`.
- **External Integrations**: **Google Gemini API** (`@google/genai`) and **Alumnx Jobs MCP** (server-side only, `post_job` hard-blocked).

```text
Browser
  │
  ▼  (first-party HTTPS + alumnx_session httpOnly cookie)
Vercel (apps/web, Next.js 16)
  ├── /              WhatsApp-style chat UI
  ├── /dashboard     Analytics, sentiment & cost dashboard
  ├── /api/health    Server proxy -> GET <API_BASE_URL>/health/deep
  └── /api/[...path] Server proxy -> <API_BASE_URL>/api/*
          │
          ▼
Neon Function (apps/api, Hono, Node.js 24, aws-us-east-2)
  ├── Lakebase Postgres (DATABASE_URL pooled runtime)
  ├── Lakebase Search (kb_chunks: vector(1024) + BM25)
  ├── Neon Object Storage (private bucket: resumes)
  ├── Google Gemini API (GEMINI_FDE_TALENT_HUNT_KEY + GEMINI_BASE_URL, logged via callGeminiLogged)
  └── Alumnx Jobs MCP (ALUMNX_MCP_URL, allowlist only)
```

---

## Current Readiness Snapshot (Verified 2 Jan 2027)

| Area | Status | Notes |
| --- | --- | --- |
| **GitHub Repo** | Synced | `https://github.com/Callme-VR/Job_agent` (`main` at `b5ac860`) |
| **Frontend Build** | PASS | `check-types`, `lint` (`--max-warnings 0`), and `next build` (Next.js 16.3.8 Turbopack) exited `0` |
| **Backend (Neon Functions)** | Live | `https://br-morning-fire-bn6zbfen-api.compute.c-10.us-east-2.aws.neon.tech` (`production` branch) — `/health/deep` reports `ok: true` for all 5 checks |
| **Secrets Hygiene** | Clean | Only `.env.example` files tracked; `.env.local` ignored; zero client-side secret leaks |
| **MCP Guardrail** | Enforced | `post_job` hard-blocked; `/health/deep` lists only `search_jobs_by_keyword` and `search_jobs_by_resume` |
| **Cookies & Proxy** | Production-safe | First-party `/api/*` proxy forwards `Set-Cookie` via `getSetCookie()`, preserves `Secure`/`HttpOnly`/`SameSite=None` on HTTPS, and avoids `content-encoding` mismatch |
| **Upload Cap** | Safe | `MAX_RESUME_BYTES = 4 MB` fits inside Vercel's 4.5 MB Route Handler body limit |
| **Vercel Config File** | Manual settings required | No `vercel.json` in repo; enter overrides from Section 2.2 in the Vercel UI |
| **`ALLOWED_WEB_ORIGIN`** | Not yet set in `.env.local` | Add your live `https://<your-app>.vercel.app` URL after first Vercel deploy (Section 2.5) |

---

## 0. Pre-Flight Checklist (Local Machine)

Run these commands from `d:\automation_project\JobSearchEngine` before pushing to GitHub or deploying.

1. **Verify no secrets or real resumes are tracked by Git:**
   ```powershell
   git status -s
   git ls-files | Select-String -Pattern "\.env|resume|\.pem"
   ```
   The `git ls-files` command must return **only** `.env.example` files (or nothing). Never commit `.env.local`, `.neon`, or real candidate resumes.

2. **Typecheck, lint, and build locally:**
   ```powershell
   Push-Location apps/web
   bun run check-types
   bun run lint
   bun run build
   Pop-Location

   Push-Location apps/api
   bun run check-types
   Pop-Location
   ```

3. **Commit and push your clean changes to GitHub** (Vercel imports directly from your Git repository):
   ```powershell
   git add -A
   git commit -m "Prepare full app for deployment"
   git push origin main
   ```

---

## 1. Deploy the Backend on Neon (`packages/db` + `neon.ts` + `apps/api`)

Skip any step you have already completed for your active Neon branch (`production` in `aws-us-east-2`).

### 1.1 Prepare Root `.env.local`

Copy `.env.example` to `.env.local` at the repository root and fill in the real values:

```env
DATABASE_URL=postgresql://USER:PASSWORD@HOST-pooler.us-east-2.aws.neon.tech/neondb?sslmode=require
DATABASE_URL_UNPOOLED=postgresql://USER:PASSWORD@HOST.us-east-2.aws.neon.tech/neondb?sslmode=require

# Alumnx FDE Talent Hunt Gemini key (requires GEMINI_BASE_URL!)
GEMINI_FDE_TALENT_HUNT_KEY=<your-fde-talent-hunt-key>
GEMINI_BASE_URL=https://fde-talent-hunt-geminikeys.onrender.com
# Optional if using a direct Google AI Studio key instead:
# GEMINI_API_KEY=<your-google-gemini-api-key>
GEMINI_FAST_MODEL=gemini-3.1-flash-lite
GEMINI_SYNTH_MODEL=gemini-3.1-flash-lite
GEMINI_FALLBACK_MODEL=gemini-3.5-flash-lite
EMBEDDING_MODEL=gemini-embedding-001
EMBEDDING_DIMENSIONS=1024

ALUMNX_MCP_URL=<your-personal-mcp-url-from-alumnx.com/jobs>

# Generate with: node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
SESSION_SECRET=<random-32-byte-hex-secret>

# Start with localhost; you will add your live Vercel URL in Section 2.5
ALLOWED_WEB_ORIGIN=http://localhost:3000
```

> Keep `DATABASE_URL` **pooled** (`-pooler`) for runtime traffic and `DATABASE_URL_UNPOOLED` **direct** (no `-pooler`) for schema pushes and SQL setup.

### 1.2 Push Schema & Enable Lakebase Search

Run schema migration and search indexes using the **unpooled** connection:

```powershell
# 1. Push Drizzle schema (conversations, messages, llm_usage_events, resumes, kb_chunks)
Push-Location packages/db
bun --env-file=../../.env.local run db:push
Pop-Location

# 2. Enable lakebase_vector + lakebase_text extensions and create ANN + BM25 indexes
psql "$env:DATABASE_URL_UNPOOLED" -f packages/db/scripts/setup-search.sql
```

*(If `psql` is not installed locally, run the contents of `packages/db/scripts/setup-search.sql` directly inside the Neon SQL Editor.)*

### 1.3 Ingest the Public Alumnx Knowledge Base

> Never pass candidate resumes into this script. It only populates the shared `kb_chunks` table.

```powershell
bun --env-file=.env.local apps/api/src/scripts/ingest-kb.ts docs/kb/alumnx-kb.txt
```

*(Use Bun as shown above. The `ingest:kb` npm script uses `node --experimental-strip-types`, which may not resolve all workspace TS imports without Bun.)*

### 1.4 Deploy `neon.ts` (Private `resumes` Bucket + `api` Function)

```powershell
# Note: on Windows, `neon deploy --env .env.local` can miss variables declared `required: true`
# (such as SESSION_SECRET). Load .env.local into the current PowerShell process first:
Get-Content ".env.local" | ForEach-Object {
  if ($_ -match "^([A-Z0-9_]+)=(.*)$") {
    $k = $matches[1]
    $v = $matches[2].Trim()
    if (($v.StartsWith('"') -and $v.EndsWith('"')) -or ($v.StartsWith("'") -and $v.EndsWith("'"))) {
      $v = $v.Substring(1, $v.Length - 2)
    }
    [System.Environment]::SetEnvironmentVariable($k, $v, "Process")
  }
}
neon deploy --env .env.local --no-env-pull
```

Check remaining FDE Talent Hunt Gemini proxy budget anytime (`₹50 / ~$0.55` per month, `30 RPM`, requests visible to organizers):

```powershell
curl.exe https://fde-talent-hunt-geminikeys.onrender.com/v1/usage -H "Authorization: Bearer YOUR_KEY"
```

When deployment completes, note your **Neon Function URL**:
`https://br-morning-fire-bn6zbfen-api.compute.c-10.us-east-2.aws.neon.tech`

Verify both health endpoints before deploying Vercel:

```powershell
$API_URL = "https://<your-neon-function-host>"
Invoke-RestMethod "$API_URL/health" | ConvertTo-Json -Depth 5
Invoke-RestMethod "$API_URL/health/deep" | ConvertTo-Json -Depth 5
```

In `/health/deep`, confirm all of these show `"ok": true`:
- `checks.postgres`
- `checks.objectStorage`
- `checks.alumnxMcp` (and `detail` lists **only** `search_jobs_by_keyword` and/or `search_jobs_by_resume`, never `post_job`)
- `checks.gemini`

---

## 2. Deploy the Frontend on Vercel (`apps/web`)

Follow the official Vercel Turborepo + Bun monorepo configuration.

### 2.1 Import Repository in Vercel

1. Go to [vercel.com/new](https://vercel.com/new) and import your GitHub repository (`Callme-VR/Job_agent`, branch `main`).
2. When prompted, click **Edit** next to **Root Directory** and select:
   ```text
   apps/web
   ```

### 2.2 Configure Build & Runtime Settings

Expand **Build and Output Settings** and set these exact overrides (because `bun.lock` and `turbo.json` live two levels above `apps/web`):

| Setting | Value |
| --- | --- |
| **Framework Preset** | `Next.js` |
| **Root Directory** | `apps/web` |
| **Install Command** | `cd ../.. && bun install` |
| **Build Command** | `cd ../.. && bunx turbo run build --filter=web` |
| **Output Directory** | `.next` (default) |
| **Node.js Version** | `24.x` (Project Settings -> General -> Node.js Version) |
| **Function Region** | `iad1` (Washington, D.C.) for lowest proxy latency to `aws-us-east-2`, or `sin1` (Singapore) for faster initial HTML load in India |

> **Why `cd ../.. && bun install` is mandatory:** Root `package.json` sets `"devEngines": { "packageManager": { "name": "bun", "version": "1.3.4" } }`. Using `npm` fails with `EBADDEVENGINES`.

*(Optional alternative to UI overrides: add the following file at `apps/web/vercel.json`, commit, and push.)*

```json
{
  "installCommand": "cd ../.. && bun install",
  "buildCommand": "cd ../.. && bunx turbo run build --filter=web",
  "outputDirectory": ".next"
}
```

### 2.3 Set Environment Variables in Vercel

Add **only** this server-side variable under **Project Settings -> Environment Variables** (for **Production** and **Preview**):

| Name | Value | Notes |
| --- | --- | --- |
| `API_BASE_URL` | `https://br-morning-fire-bn6zbfen-api.compute.c-10.us-east-2.aws.neon.tech` | No trailing slash. Used by `apps/web/app/api/[...path]/route.ts` and `apps/web/app/api/health/route.ts`. |

> **Security rule:** Do **not** add `GEMINI_FDE_TALENT_HUNT_KEY`, `GEMINI_API_KEY`, `GEMINI_BASE_URL`, `ALUMNX_MCP_URL`, `DATABASE_URL`, `DATABASE_URL_UNPOOLED`, `AWS_SECRET_ACCESS_KEY`, or `SESSION_SECRET` to Vercel. All secrets stay exclusively on Neon (`apps/api`).

### 2.4 Vercel Platform Limits & Region Notes

- **Request body limit (4.5 MB):** Standard Vercel Node.js Route Handlers cap inbound payloads at **4.5 MB**. This app enforces `MAX_RESUME_BYTES = 4 MB`, so valid PDF/DOCX uploads fit safely with multipart overhead.
- **Function timeout (`maxDuration`):** With **Fluid Compute** enabled (default on Vercel), Node.js Route Handlers default to **300 seconds** across plans (including Hobby), which is plenty for multi-step Gemini + MCP chat turns. You can also explicitly export `export const maxDuration = 60;` in `apps/web/app/api/[...path]/route.ts` if you want a tighter cap.
- **Region choice (Project Settings -> Functions -> Function Region):**
  - **`iad1` (Washington, D.C., US East):** Lowest latency from Vercel's proxy to your Neon Function in `aws-us-east-2` (Ohio). Recommended if API proxy speed is the priority.
  - **`sin1` (Singapore):** Lower initial HTML load time for users in India, with slightly higher proxy hop latency to `us-east-2`.
- **First-party cookies:** `apps/web/app/api/[...path]/route.ts` proxies `/api/*` on the same origin and forwards `Set-Cookie` headers cleanly (`Secure` stays enabled on HTTPS `*.vercel.app`).

### 2.5 Deploy & Update Backend CORS (`ALLOWED_WEB_ORIGIN`)

1. Click **Deploy** in Vercel and wait for the build to finish.
2. Copy your live production URL (for example, `https://job-search-engine-web.vercel.app`, with **no trailing slash**).
3. Update `ALLOWED_WEB_ORIGIN` in root `.env.local` (comma-separated to keep local dev working):
   ```env
   ALLOWED_WEB_ORIGIN=https://job-search-engine-web.vercel.app,http://localhost:3000
   ```
4. Redeploy the Neon Function so it picks up the new origin:
   ```powershell
   neon deploy --env .env.local
   ```

*(If you later attach a custom domain on Vercel, add that exact `https://` origin to `ALLOWED_WEB_ORIGIN` and re-run `neon deploy --env .env.local`.)*

---

## 3. Post-Deploy Verification Checklist

Test everything on the **live Vercel URL** (not localhost):

### 3.1 Health Check
Open `https://<your-app>.vercel.app/api/health` in your browser.
- Confirm top-level `"ok": true`.
- Confirm `checks.postgres.ok`, `checks.objectStorage.ok`, `checks.alumnxMcp.ok`, and `checks.gemini.ok` are all `true`.

### 3.2 Scope 1: Knowledge Base Chat & Memory
- Ask: `"What programs does Alumnx AI Labs offer?"`
  - Live agent activity trace appears in the assistant slot and transitions cleanly into the reply.
  - Response cites retrieved Alumnx KB sections inside the collapsible **`N KB sources`** block (chat UI stays clean without dates, token counts, or costs).
- Ask an out-of-scope question: `"What is Alumnx AI Labs' revenue for 2025?"`
  - Assistant explicitly states the information is not in the Alumnx Knowledge Base (abstention alert appears).
- Refresh the browser tab.
  - Your conversation history and messages reload from Postgres via the signed `alumnx_session` cookie.

### 3.3 Scope 2: Resume Upload & Live Job Matching
- Upload a synthetic or your own **PDF or DOCX (`<= 4 MB`)** using the paperclip button.
  - Resume activity animation appears in place, then the private attachment bar shows filename, size, and extracted skill count.
  - Clicking **Download** opens a short-lived presigned URL.
- Ask: `"Suggest relevant AI Engineer jobs for my resume."`
  - Ranked job cards render with distinct blue company names, score-tiered match badges (emerald `>=75%`, amber `50–74%`, rose `<50%`), fit reason, skills to highlight, source (`Resume search (MCP)` / `Keyword search (MCP)`), and real `https://alumnx.com/jobs/...` links.
- Click **Delete** on the resume strip and confirm deletion succeeds.

### 3.4 Scope 3: Feedback, Sentiment & Dashboard
- Click **Happy**, **Neutral**, or **Not happy** on an assistant reply.
- Navigate to `https://<your-app>.vercel.app/dashboard`.
  - Confirm KPIs, question categories, token/cost charts, and stage breakdown load from Postgres.
  - Confirm feedback source clearly distinguishes **`Human Provided`** from **`AI Evaluated`**, and that the conversation you clicked stays `Human Provided`.

### 3.5 Optional: Automated Eval Suite Against Live Backend
```powershell
$env:EVAL_API_BASE_URL = "https://<your-neon-function-host>"
bun --env-file=.env.local apps/api/src/scripts/eval-agent.ts
```

### 3.6 Security Check Before Recording Demo Video
- Open browser DevTools -> Network & Console on the live Vercel URL.
- Confirm **zero** requests go directly to `alumnx.com/mcp`, `fde-talent-hunt-geminikeys.onrender.com`, or `generativelanguage.googleapis.com`.
- Confirm **zero** API keys, `DATABASE_URL`, or `ALUMNX_MCP_URL` values appear in responses, logs, GitHub, or your demo video.

---

## 4. Troubleshooting

| Symptom | Likely Cause | Fix |
| --- | --- | --- |
| Vercel build fails with `EBADDEVENGINES` or `Cannot find module 'turbo'` | Install/Build ran with `npm` or inside `apps/web` | Set Install Command to `cd ../.. && bun install` and Build Command to `cd ../.. && bunx turbo run build --filter=web`. |
| `neon deploy` says `SESSION_SECRET is required and unset` | Windows CLI `--env` loader quirk | Load `.env.local` into `$env:` first (Section 1.4), then run `neon deploy --env .env.local --no-env-pull`. |
| `502 Could not reach backend API` from `/api/*` | Wrong or unreachable `API_BASE_URL` in Vercel | Verify `API_BASE_URL` has no trailing slash and `GET <API_BASE_URL>/health` responds `200`. Redeploy Vercel after editing env vars. |
| `503 Google Gemini API key is missing` or `401 invalid` | `GEMINI_FDE_TALENT_HUNT_KEY` or `GEMINI_BASE_URL` missing/invalid on Neon Function | Verify both keys in `.env.local` (`GEMINI_BASE_URL=https://fde-talent-hunt-geminikeys.onrender.com`) and redeploy Neon Function. |
| `429 Monthly FDE Talent Hunt Gemini budget reached` | Proxy ₹50 (`~$0.55`) monthly cap exhausted | Check usage via `curl.exe https://fde-talent-hunt-geminikeys.onrender.com/v1/usage -H "Authorization: Bearer YOUR_KEY"`. |
| CORS error or blocked request from Vercel | `ALLOWED_WEB_ORIGIN` does not match exact Vercel URL | Add `https://<your-project>.vercel.app` (exact scheme + host, no trailing slash) to `ALLOWED_WEB_ORIGIN` and run `neon deploy --env .env.local`. |
| Chat history disappears on page refresh | Cookie blocked or `SESSION_SECRET` changed/missing | Confirm `SESSION_SECRET` is set (`>= 16` chars) on Neon and you are using `https://` on Vercel (first-party `/api/*` proxy). |
| `413 Payload Too Large` on resume upload | File exceeds 4 MB / Vercel 4.5 MB limit | Test with a PDF or DOCX under 4 MB. |
| Every KB question abstains | `kb_chunks` empty or search indexes missing | Re-run `setup-search.sql` and `ingest-kb.ts` against `DATABASE_URL_UNPOOLED` / `.env.local`. |
| Resume upload fails with storage error | Private `resumes` bucket not deployed | Run `neon deploy --env .env.local` and recheck `GET /health/deep` -> `checks.objectStorage.ok`. |
| `alumnxMcp` fails in `/health/deep` | Invalid/expired `ALUMNX_MCP_URL` | Copy your fresh personal MCP link from `https://alumnx.com/jobs` into `.env.local` and re-run `neon deploy --env .env.local`. |

---

## 5. Final Deliverables Check

- [ ] Live **Vercel production URL** tested end-to-end (Scope 1, 2, 3)
- [ ] Clean **GitHub repository URL** with runnable `README.md` and no committed secrets
- [ ] **2 to 3 minute demo video** recorded with keys, `.env.local`, and personal MCP URL hidden
- [ ] Rotate `GEMINI_FDE_TALENT_HUNT_KEY`, `SESSION_SECRET`, or `ALUMNX_MCP_URL` immediately if any value was ever exposed on screen or in logs
- [ ] Optional cleanup: remove unused `apps/web/components/app-header.tsx` and unused `@repo/ui` dependency from `apps/web/package.json`
- [ ] Optional: add `export const maxDuration = 60;` in `apps/web/app/api/[...path]/route.ts` if you want a tighter timeout cap than Fluid Compute's 300s default
