import { index, integer, numeric, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { conversations } from "./conversations.js";
import { messages } from "./messages.js";

/**
 * Stage-wise LLM telemetry log (Scope 1 & Scope 3).
 * Every model call MUST insert a row here via `callGeminiLogged()`.
 */
export const llmUsageEvents = pgTable(
  "llm_usage_events",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    conversationId: uuid("conversation_id")
      .notNull()
      .references(() => conversations.id, { onDelete: "cascade" }),
    messageId: uuid("message_id").references(() => messages.id, { onDelete: "set null" }),
    stage: text("stage").notNull(), // intent_route | kb_embed | resume_parse | job_rerank | answer_gen | sentiment_eval
    model: text("model").notNull(),
    inputTokens: integer("input_tokens").notNull().default(0),
    outputTokens: integer("output_tokens").notNull().default(0),
    estimatedCostUsd: numeric("estimated_cost_usd", { precision: 12, scale: 8 })
      .notNull()
      .default("0"),
    latencyMs: integer("latency_ms").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("llm_usage_conversation_idx").on(table.conversationId),
    index("llm_usage_message_idx").on(table.messageId),
    index("llm_usage_stage_idx").on(table.stage),
    index("llm_usage_created_at_idx").on(table.createdAt),
  ],
);

export type LlmUsageEventRow = typeof llmUsageEvents.$inferSelect;
export type NewLlmUsageEventRow = typeof llmUsageEvents.$inferInsert;
