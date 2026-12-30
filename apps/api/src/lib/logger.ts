import { randomUUID } from "node:crypto";

/**
 * Compact, readable server console logger for `apps/api`.
 * - Uses subtle ANSI colors only when stdout is an interactive TTY.
 * - Keeps plain, scannable columns in cloud logs (Neon Functions / Vercel).
 * - Redacts secrets (API keys, Postgres URLs, personal MCP links) defensively.
 */

type LogLevel = "INFO" | "OK" | "WARN" | "FAIL";

const USE_COLOR = Boolean(
  typeof process !== "undefined" &&
    process.stdout?.isTTY &&
    !process.env.NO_COLOR &&
    process.env.TERM !== "dumb",
);

const C = {
  reset: "\x1b[0m",
  dim: "\x1b[2m",
  cyan: "\x1b[36m",
  green: "\x1b[32m",
  yellow: "\x1b[33m",
  red: "\x1b[31m",
  bold: "\x1b[1m",
};

function paint(color: string, text: string): string {
  return USE_COLOR ? `${color}${text}${C.reset}` : text;
}

function timestamp(): string {
  const now = new Date();
  return now.toISOString().slice(11, 23); // HH:mm:ss.SSS
}

export function redactSensitive(text: string): string {
  return text
    .replace(/AIza[0-9A-Za-z_-]{20,}/g, "[REDACTED_KEY]")
    .replace(/postgres(?:ql)?:\/\/[^\s"']+/gi, "[REDACTED_DB_URL]")
    .replace(/https?:\/\/api\.alumnx\.com\/mcp\/[^\s"']+/gi, "[REDACTED_MCP_URL]")
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, "Bearer [REDACTED]");
}

function formatMeta(meta?: Record<string, unknown>): string {
  if (!meta) return "";
  const parts: string[] = [];
  for (const [k, v] of Object.entries(meta)) {
    if (v === undefined || v === null || v === "") continue;
    const raw =
      typeof v === "string"
        ? v.includes(" ")
          ? JSON.stringify(redactSensitive(v))
          : redactSensitive(v)
        : Array.isArray(v)
          ? JSON.stringify(v)
          : String(v);
    parts.push(`${k}=${raw}`);
  }
  return parts.length > 0 ? `  ${paint(C.dim, parts.join(" "))}` : "";
}

function emit(
  level: LogLevel,
  scope: string,
  message: string,
  meta?: Record<string, unknown>,
): void {
  const ts = paint(C.dim, timestamp());
  const badgeColor =
    level === "OK"
      ? C.green
      : level === "WARN"
        ? C.yellow
        : level === "FAIL"
          ? C.red
          : C.cyan;
  const badge = paint(badgeColor, level.padEnd(4));
  const tag = paint(C.bold, `[${scope}]`.padEnd(10));
  const line = `${ts}  ${badge}  ${tag} ${redactSensitive(message)}${formatMeta(meta)}`;

  if (level === "FAIL") {
    console.error(line);
  } else if (level === "WARN") {
    console.warn(line);
  } else {
    console.log(line);
  }
}

export function newRequestId(): string {
  return randomUUID().slice(0, 8);
}

export const log = {
  info: (scope: string, msg: string, meta?: Record<string, unknown>) =>
    emit("INFO", scope, msg, meta),
  ok: (scope: string, msg: string, meta?: Record<string, unknown>) =>
    emit("OK", scope, msg, meta),
  warn: (scope: string, msg: string, meta?: Record<string, unknown>) =>
    emit("WARN", scope, msg, meta),
  fail: (scope: string, msg: string, meta?: Record<string, unknown>) =>
    emit("FAIL", scope, msg, meta),
  http: (params: {
    reqId: string;
    method: string;
    path: string;
    status: number;
    ms: number;
  }) => {
    const level: LogLevel =
      params.status >= 500
        ? "FAIL"
        : params.status >= 400
          ? "WARN"
          : "OK";
    emit(level, "http", `${params.method.padEnd(6)} ${params.path} -> ${params.status}`, {
      ms: `${params.ms}ms`,
      req: params.reqId,
    });
  },
  errorBlock: (scope: string, err: unknown, meta?: Record<string, unknown>) => {
    const msg = err instanceof Error ? err.message : String(err);
    emit("FAIL", scope, msg, meta);
    if (err instanceof Error && err.stack) {
      const topLines = err.stack
        .split("\n")
        .slice(1, 4)
        .map((l) => `    ${redactSensitive(l.trim())}`)
        .join("\n");
      if (topLines) console.error(paint(C.dim, topLines));
    }
  },
};
