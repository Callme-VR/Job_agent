import { index, integer, numeric, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

/**
 * Stores conversation threads across browser sessions (Scope 1 & Scope 3).
 *
 * Invariant:
 * - When `sentimentSource` is "human_provided", AI sentiment evaluation MUST NEVER overwrite it.
 * - `totalInputTokens`, `totalOutputTokens`, and `totalCostUsd` hold conversation-level rollups.
 */
export const conversations = pgTable(
  "conversations",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    sessionId: text("session_id").notNull(),
    title: text("title").notNull().default("New conversation"),
    questionCategory: text("question_category").notNull().default("Others"),
    sentimentLabel: text("sentiment_label"), // happy | neutral | not_happy
    sentimentSource: text("sentiment_source"), // human_provided | ai_evaluated
    sentimentConfidence: numeric("sentiment_confidence", { precision: 4, scale: 3 }),
    sentimentReason: text("sentiment_reason"),
    totalInputTokens: integer("total_input_tokens").notNull().default(0),
    totalOutputTokens: integer("total_output_tokens").notNull().default(0),
    totalCostUsd: numeric("total_cost_usd", { precision: 12, scale: 8 }).notNull().default("0"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("conversations_session_id_idx").on(table.sessionId),
    index("conversations_created_at_idx").on(table.createdAt),
    index("conversations_category_idx").on(table.questionCategory),
  ],
);

export type ConversationRow = typeof conversations.$inferSelect;
export type NewConversationRow = typeof conversations.$inferInsert;
