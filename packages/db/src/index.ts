import { attachDatabasePool } from "@neon/functions";
import { drizzle } from "drizzle-orm/node-postgres";
import { sql } from "drizzle-orm";
import { Pool } from "pg";
import * as schema from "./schema/index.js";

/**
 * Pooled PostgreSQL connection (`pg` Pool) for long-running runtimes (Neon Functions & Node.js server).
 * - Module-scope pool reused across requests on the same isolate (`max: 5`).
 * - `attachDatabasePool(pool)` prevents idle disconnects from crashing the isolate.
 * - Uses pooled `DATABASE_URL` (`-pooler`); migrations use direct `DATABASE_URL_UNPOOLED`.
 */
let _pool: Pool | null = null;
let _db: ReturnType<typeof drizzle<typeof schema>> | null = null;

export function getPool(): Pool {
  if (!_pool) {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) {
      throw new Error("DATABASE_URL is not set. Run `neon env pull` or configure .env.local.");
    }
    _pool = new Pool({
      connectionString,
      max: 5,
      idleTimeoutMillis: 30_000,
    });
    attachDatabasePool(_pool);
  }
  return _pool;
}

export function getDb() {
  if (!_db) {
    _db = drizzle(getPool(), { schema });
  }
  return _db;
}

/** Transaction ID expression for Neon Realtime `awaitTxId()` returned from write statements. */
export const currentTxId = sql<string>`pg_current_xact_id()::text`;

export type DbClient = ReturnType<typeof getDb>;
export * from "./schema/index.js";
export {
  and,
  asc,
  desc,
  eq,
  getTableColumns,
  gte,
  inArray,
  isNull,
  lte,
  ne,
  or,
  sql,
} from "drizzle-orm";
