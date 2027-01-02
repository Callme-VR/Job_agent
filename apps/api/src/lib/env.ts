/**
 * Centralized environment access for `apps/api`.
 * Never log or return raw secret values from this module.
 */

export function getSessionSecret(): string {
  const secret = process.env.SESSION_SECRET?.trim();
  if (secret && secret.length >= 16) return secret;
  if (process.env.NODE_ENV === "production") {
    throw new Error("SESSION_SECRET must be set (>= 16 chars) in production.");
  }
  return "dev-only-insecure-session-secret-change-me";
}

export function getAllowedOrigins(): string[] {
  const raw = process.env.ALLOWED_WEB_ORIGIN ?? "http://localhost:3000";
  return raw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

export function getStorageBucketName(): string {
  return process.env.NEON_STORAGE_BUCKET?.trim() || "resumes";
}

export const FDE_GEMINI_BASE_URL = "https://fde-talent-hunt-geminikeys.onrender.com";

export function getGeminiApiKey(): string {
  return (
    process.env.GEMINI_FDE_TALENT_HUNT_KEY?.trim() ||
    process.env.GEMINI_API_KEY?.trim() ||
    ""
  );
}

export function getGeminiBaseUrl(): string | undefined {
  const explicit = process.env.GEMINI_BASE_URL?.trim();
  if (explicit) return explicit;
  // Auto-apply the Alumnx proxy base URL whenever the Talent Hunt key env var is set
  if (process.env.GEMINI_FDE_TALENT_HUNT_KEY?.trim()) {
    return FDE_GEMINI_BASE_URL;
  }
  return undefined;
}

export function getFastModel(): string {
  return process.env.GEMINI_FAST_MODEL?.trim() || "gemini-3.1-flash-lite";
}

export function getSynthModel(): string {
  return process.env.GEMINI_SYNTH_MODEL?.trim() || "gemini-3.1-flash-lite";
}

export function getFallbackModel(): string {
  return process.env.GEMINI_FALLBACK_MODEL?.trim() || "gemini-3.5-flash-lite";
}

export function getEmbeddingModel(): string {
  return process.env.EMBEDDING_MODEL?.trim() || "gemini-embedding-001";
}

export function getEmbeddingDimensions(): number {
  const parsed = Number(process.env.EMBEDDING_DIMENSIONS ?? "1024");
  return Number.isInteger(parsed) && parsed > 0 ? parsed : 1024;
}

export function getServiceStatus() {
  const geminiConfigured = Boolean(getGeminiApiKey());
  return {
    postgresConfigured: Boolean(process.env.DATABASE_URL?.trim()),
    objectStorageConfigured: Boolean(
      process.env.AWS_ACCESS_KEY_ID?.trim() &&
        process.env.AWS_SECRET_ACCESS_KEY?.trim() &&
        process.env.AWS_ENDPOINT_URL_S3?.trim(),
    ),
    geminiConfigured,
    geminiBaseUrlConfigured: Boolean(getGeminiBaseUrl()),
    activeLlmProvider: geminiConfigured ? "google_genai" : "unconfigured",
    realtimeConfigured: Boolean(
      process.env.NEON_REALTIME_SECRET?.trim() &&
        process.env.DATABASE_URL?.trim(),
    ),
    alumnxMcpConfigured: Boolean(process.env.ALUMNX_MCP_URL?.trim()),
    neonBranch: process.env.NEON_BRANCH || "local",
  };
}
