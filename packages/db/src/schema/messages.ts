import { index, jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { conversations } from "./conversations.js";

export interface StoredMessageMetadata {
  citations?: Array<{ sectionTitle: string; docSource: string }>;
  abstained?: boolean;
  resumeId?: string;
  jobCards?: Array<{
    title: string;
    company: string;
    location: string;
    jobUrl: string;
    matchScore: number;
    fitReason: string;
    highlightSkills: string[];
    sourceTool: "search_jobs_by_keyword" | "search_jobs_by_resume";
  }>;
  usage?: {
    inputTokens: number;
    outputTokens: number;
    estimatedCostUsd: number;
    stages: Array<{
      stage: string;
      model: string;
      inputTokens: number;
      outputTokens: number;
      estimatedCostUsd: number;
      latencyMs: number;
    }>;
  };
}

/**
 * Stores every message in a conversation (Scope 1, 2, 3).
 *
 * NOTE: There is intentionally NO synced Alumnx jobs catalog table.
 * Only the lightweight jobCards snapshot already shown in an assistant reply is saved
 * inside `metadataJson` so users can reopen old chats without losing prior cards.
 */
export const messages = pgTable(
  "messages",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    conversationId: uuid("conversation_id")
      .notNull()
      .references(() => conversations.id, { onDelete: "cascade" }),
    role: text("role").notNull(), // user | assistant
    content: text("content").notNull(),
    metadataJson: jsonb("metadata_json").$type<StoredMessageMetadata>(),
    feedbackLabel: text("feedback_label"), // happy | neutral | not_happy (explicit human vote)
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("messages_conversation_id_idx").on(table.conversationId),
    index("messages_created_at_idx").on(table.createdAt),
  ],
);

export type MessageRow = typeof messages.$inferSelect;
export type NewMessageRow = typeof messages.$inferInsert;
