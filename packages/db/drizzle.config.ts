import "dotenv/config";
import { defineConfig } from "drizzle-kit";

// IMPORTANT: Schema migrations MUST use DATABASE_URL_UNPOOLED (direct connection, NO -pooler).
// Runtime queries in apps/api MUST use DATABASE_URL (pooled connection, WITH -pooler).
const url = process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL;

if (!url) {
  throw new Error(
    "Missing DATABASE_URL_UNPOOLED (or fallback DATABASE_URL) for Drizzle Kit migrations.",
  );
}

export default defineConfig({
  schema: "./src/schema/index.ts",
  out: "./drizzle",
  dialect: "postgresql",
  dbCredentials: { url },
  strict: true,
  verbose: true,
});
