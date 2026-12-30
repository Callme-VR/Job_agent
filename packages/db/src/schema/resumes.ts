import { index, integer, jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { conversations } from "./conversations.js";

export interface StoredResumeProfile {
  skills: string[];
  experienceYears: number | null;
  seniority: string | null;
  targetRoles: string[];
  domains: string[];
  education: string[];
  locations: string[];
}

/**
 * Metadata and parsed profile for uploaded candidate resumes (Scope 2).
 *
 * Security invariants:
 * - Raw PDF/DOCX bytes NEVER enter PostgreSQL — they live in the private Neon Object Storage bucket (`resumes`).
 * - Candidate resumes are NEVER ingested into the shared `kb_chunks` table.
 * - Scoped to `sessionId` and `conversationId`.
 */
export const resumes = pgTable(
  "resumes",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    conversationId: uuid("conversation_id")
      .notNull()
      .references(() => conversations.id, { onDelete: "cascade" }),
    sessionId: text("session_id").notNull(),
    objectKey: text("object_key").notNull().unique(),
    originalFilename: text("original_filename").notNull(),
    mimeType: text("mime_type").notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    parsedProfileJson: jsonb("parsed_profile_json").$type<StoredResumeProfile>().notNull(),
    extractedText: text("extracted_text").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("resumes_session_id_idx").on(table.sessionId),
    index("resumes_conversation_id_idx").on(table.conversationId),
  ],
);

export type ResumeRow = typeof resumes.$inferSelect;
export type NewResumeRow = typeof resumes.$inferInsert;
