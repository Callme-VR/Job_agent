/// <reference types="node" />
import { defineConfig } from "@neon/config/v1";

/**
 * Neon Infrastructure-as-Code configuration for Alumnx AI Labs FDE Agent (`JobSearchEngine`).
 *
 * Services declared here:
 * - Lakebase Postgres (always included)
 * - buckets.resumes: Private S3-compatible Neon Object Storage for candidate PDF/DOCX uploads
 * - functions.api: Long-running Node.js 24 Hono API (slug must match ^[a-z0-9]{1,20}$)
 * - preview.realtime: Live SQL queries over conversations/messages/analytics
 *
 * LLM provider: Google Gemini via `@google/genai` (`GEMINI_FDE_TALENT_HUNT_KEY` + `GEMINI_BASE_URL`,
 * or direct `GEMINI_API_KEY`).
 * Deploy with: `neon deploy --env .env.local`
 */
export default defineConfig({
  buckets: {
    resumes: {
      access: "private",
    },
  },
  functions: {
    api: {
      name: "alumnx fde api",
      source: "apps/api/src/index.ts",
      env: {
        // Alumnx FDE Talent Hunt Gemini proxy key & base URL (preferred)
        GEMINI_FDE_TALENT_HUNT_KEY: {
          value: process.env.GEMINI_FDE_TALENT_HUNT_KEY,
          required: false,
        },
        GEMINI_BASE_URL: {
          value: process.env.GEMINI_BASE_URL,
          required: false,
        },
        // Optional direct Google AI Studio key fallback
        GEMINI_API_KEY: { value: process.env.GEMINI_API_KEY, required: false },
        // Personal Alumnx Jobs MCP server URL (server-side ONLY, never exposed to browser)
        ALUMNX_MCP_URL: { value: process.env.ALUMNX_MCP_URL, required: false },
        // Secret used to sign httpOnly guest session cookies (HMAC-SHA256)
        SESSION_SECRET: { value: process.env.SESSION_SECRET, required: true },
        // Allowed CORS origin for apps/web
        ALLOWED_WEB_ORIGIN: {
          value: process.env.ALLOWED_WEB_ORIGIN,
          required: false,
        },
        // Optional Google Gemini model overrides
        GEMINI_FAST_MODEL: {
          value: process.env.GEMINI_FAST_MODEL,
          required: false,
        },
        GEMINI_SYNTH_MODEL: {
          value: process.env.GEMINI_SYNTH_MODEL,
          required: false,
        },
        GEMINI_FALLBACK_MODEL: {
          value: process.env.GEMINI_FALLBACK_MODEL,
          required: false,
        },
        EMBEDDING_MODEL: {
          value: process.env.EMBEDDING_MODEL,
          required: false,
        },
      },
    },
  },
  preview: {
    realtime: true,
  },
});
