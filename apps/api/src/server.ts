import "dotenv/config";
import { serve } from "@hono/node-server";
import { getServiceStatus } from "./lib/env.js";
import { log } from "./lib/logger.js";
import app from "./index.js";

const port = Number(process.env.PORT ?? "3001");

serve(
  {
    fetch: app.fetch,
    port,
  },
  (info) => {
    const s = getServiceStatus();
    log.ok("server", `alumnx-fde-api listening on http://localhost:${info.port}`, {
      branch: s.neonBranch,
    });
    log.info("services", "config check", {
      db: s.postgresConfigured ? "ok" : "MISSING",
      storage: s.objectStorageConfigured ? "ok" : "MISSING",
      gemini: s.geminiConfigured ? "ok" : "MISSING",
      mcp: s.alumnxMcpConfigured ? "ok" : "MISSING",
      realtime: s.realtimeConfigured ? "ok" : "MISSING",
    });
  },
);
