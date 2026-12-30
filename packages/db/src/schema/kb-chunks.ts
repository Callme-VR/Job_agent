import { sql } from "drizzle-orm";
import { customType, index, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

const vector = customType<{ data: number[]; driverData: string; config: { dimensions: number } }>({
  dataType(config) {
    return `vector(${config?.dimensions ?? 1024})`;
  },
  toDriver(value: number[]) {
    return `[${value.join(",")}]`;
  },
  fromDriver(value: string) {
    return value
      .replace(/^\[|\]$/g, "")
      .split(",")
      .filter(Boolean)
      .map(Number);
  },
});

const tsvector = customType<{ data: string; driverData: string }>({
  dataType() {
    return "tsvector";
  },
});

/**
 * Shared Alumnx AI Labs Knowledge Base chunks (Scope 1 — Lakebase Search).
 *
 * Security invariant:
 * - Contains ONLY public Alumnx Knowledge Base content (founders, programs, cohorts, success stories).
 * - NEVER insert private candidate resumes into this table.
 *
 * Note: Lakebase extensions and indexes are created by `scripts/setup-search.sql`:
 * - CREATE EXTENSION IF NOT EXISTS lakebase_vector CASCADE;
 * - CREATE EXTENSION IF NOT EXISTS lakebase_text;
 * - CREATE INDEX kb_chunks_embedding_ann ON kb_chunks USING lakebase_ann (embedding vector_cosine_ops);
 * - CREATE INDEX kb_chunks_content_bm25 ON kb_chunks USING lakebase_bm25 (content_tsv);
 */
export const kbChunks = pgTable(
  "kb_chunks",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    docSource: text("doc_source").notNull().default("alumnx-kb"),
    sectionTitle: text("section_title").notNull(),
    content: text("content").notNull(),
    embedding: vector("embedding", { dimensions: 1024 }),
    contentTsv: tsvector("content_tsv").generatedAlwaysAs(
      sql`to_tsvector('english', coalesce(section_title, '') || ' ' || content)`,
    ),
    contentHash: text("content_hash").notNull().unique(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index("kb_chunks_doc_source_idx").on(table.docSource)],
);

export type KbChunkRow = typeof kbChunks.$inferSelect;
export type NewKbChunkRow = typeof kbChunks.$inferInsert;
