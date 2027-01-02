import { getDb, sql } from "@repo/db";
import { Hono } from "hono";
import { cors } from "hono/cors";
import { getAllowedOrigins, getServiceStatus } from "./lib/env.js";
import { log, newRequestId } from "./lib/logger.js";
import { listAllowedAvailableTools } from "./lib/mcp/alumnxJobs.js";
import { checkStorageHealth } from "./lib/storage.js";
import { analyticsRouter } from "./routes/analytics.js";
import { chatRouter } from "./routes/chat.js";
import { conversationsRouter } from "./routes/conversations.js";
import { feedbackRouter } from "./routes/feedback.js";
import { resumesRouter } from "./routes/resumes.js";

/**
 * Alumnx AI Labs FDE Backend API (Hono + TypeScript).
 *
 * Exports `default app` directly for Neon Functions (`fetch(request)` compatible)
 * AND can run standalone via `src/server.ts` (`@hono/node-server`).
 */
export const app = new Hono<{ Variables: { reqId: string } }>();

app.use("*", async (c, next) => {
  const reqId = c.req.header("x-request-id")?.trim() || newRequestId();
  c.set("reqId", reqId);
  c.header("x-request-id", reqId);
  const started = Date.now();
  await next();
  if (c.req.method !== "OPTIONS") {
    log.http({
      reqId,
      method: c.req.method,
      path: c.req.path,
      status: c.res.status,
      ms: Date.now() - started,
    });
  }
});

const allowedOrigins = getAllowedOrigins();
app.use(
  "*",
  cors({
    origin: (origin) => {
      if (!origin) return allowedOrigins[0] ?? "*";
      return allowedOrigins.includes(origin) ? origin : "";
    },
    credentials: true,
    allowHeaders: ["Content-Type", "Authorization"],
    allowMethods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
  }),
);

app.onError((err, c) => {
  const reqId = c.get("reqId") ?? "unknown";
  log.errorBlock("api", err, {
    req: reqId,
    method: c.req.method,
    path: c.req.path,
  });
  const raw = err.message || "";

  if (raw.includes("GEMINI_API_KEY is not configured")) {
    return c.json(
      {
        error:
          "Google Gemini API key is missing. Add GEMINI_API_KEY to .env.local and run `neon deploy --env .env.local`.",
      },
      503,
    );
  }

  if (raw.includes("API_KEY_INVALID") || raw.includes("API key not valid")) {
    return c.json(
      {
        error:
          "Gemini API key appears invalid (or GEMINI_BASE_URL is missing for the FDE Talent Hunt proxy). Verify GEMINI_FDE_TALENT_HUNT_KEY and GEMINI_BASE_URL in .env.local and redeploy.",
      },
      401,
    );
  }

  if (raw.toLowerCase().includes("monthly budget")) {
    return c.json(
      {
        error:
          "Monthly FDE Talent Hunt Gemini budget (₹50 / ~$0.55) has been reached. Check usage at /v1/usage.",
      },
      429,
    );
  }

  return c.json(
    {
      error:
        process.env.NODE_ENV === "production"
          ? "Internal server error"
          : raw || "Internal server error",
    },
    500,
  );
});

app.get("/", (c) =>
  c.json({
    service: "alumnx-fde-api",
    status: "ok",
    endpoints: [
      "GET /health",
      "GET /health/deep",
      "/api/conversations",
      "POST /api/chat",
      "/api/resumes",
      "POST /api/feedback",
      "GET /api/analytics",
    ],
  }),
);

// Fast liveness + env configuration summary (never leaks secret values!)
app.get("/health", (c) =>
  c.json({
    ok: true,
    services: getServiceStatus(),
  }),
);

// Deep live check for PostgreSQL, Neon Object Storage, and Alumnx MCP allowlist
app.get("/health/deep", async (c) => {
  const status = getServiceStatus();
  const checks: Record<string, { ok: boolean; detail?: string | string[] }> = {};

  if (status.postgresConfigured) {
    try {
      const db = getDb();
      await db.execute(sql`SELECT 1 AS ok`);
      checks.postgres = { ok: true };
    } catch (err) {
      checks.postgres = { ok: false, detail: err instanceof Error ? err.message : String(err) };
    }
  } else {
    checks.postgres = { ok: false, detail: "DATABASE_URL not set" };
  }

  if (status.objectStorageConfigured) {
    const storageRes = await checkStorageHealth();
    checks.objectStorage = { ok: storageRes.ok, detail: storageRes.error };
  } else {
    checks.objectStorage = { ok: false, detail: "AWS_* env vars not set" };
  }

  if (status.alumnxMcpConfigured) {
    try {
      const tools = await listAllowedAvailableTools();
      checks.alumnxMcp = { ok: true, detail: tools };
    } catch (err) {
      checks.alumnxMcp = { ok: false, detail: err instanceof Error ? err.message : String(err) };
    }
  } else {
    checks.alumnxMcp = { ok: false, detail: "ALUMNX_MCP_URL not set" };
  }

  checks.gemini = {
    ok: status.geminiConfigured,
    detail: status.geminiConfigured
      ? status.geminiBaseUrlConfigured
        ? "google_genai (custom base URL)"
        : "google_genai"
      : "GEMINI_FDE_TALENT_HUNT_KEY / GEMINI_API_KEY not set",
  };
  checks.realtime = {
    ok: status.realtimeConfigured,
    detail: status.realtimeConfigured ? "configured" : "NEON_REALTIME_SECRET not set",
  };

  return c.json({ ok: true, checks, services: status });
});

app.route("/api/conversations", conversationsRouter);
app.route("/api/chat", chatRouter);
app.route("/api/resumes", resumesRouter);
app.route("/api/feedback", feedbackRouter);
app.route("/api/analytics", analyticsRouter);

export default app;
