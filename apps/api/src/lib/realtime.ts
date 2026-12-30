import { createRealtime } from "@neon/realtime/server";
import { drizzleAdapter } from "@neon/realtime-drizzle";
import {
  and,
  asc,
  conversations,
  desc,
  eq,
  getDb,
  messages,
} from "@repo/db";

/**
 * Neon Realtime server helper (seals read-only live SQL queries with NEON_REALTIME_SECRET).
 *
 * Security invariants:
 * - Always authorize session ownership before calling `seal()`.
 * - Never expose `NEON_REALTIME_SECRET` to browser code.
 * - Tables must have primary keys and NO Row-Level Security (Realtime rejects RLS).
 * - Selected object keys MUST match PostgreSQL snake_case column names exactly.
 */

function getDatabaseName(): string {
  const raw = process.env.DATABASE_URL;
  if (!raw) return "neondb";
  try {
    const parsed = new URL(raw);
    return parsed.pathname.replace(/^\//, "") || "neondb";
  } catch {
    return "neondb";
  }
}

function buildRealtime(secret: string) {
  return createRealtime({
    secret,
    db: getDatabaseName(),
    adapter: drizzleAdapter(),
  });
}

let _realtime: ReturnType<typeof buildRealtime> | null = null;

export function isRealtimeConfigured(): boolean {
  return Boolean(process.env.NEON_REALTIME_SECRET?.trim() && process.env.DATABASE_URL?.trim());
}

function getRealtimeInstance() {
  if (!_realtime) {
    const secret = process.env.NEON_REALTIME_SECRET?.trim();
    if (!secret) {
      throw new Error("NEON_REALTIME_SECRET is not configured. Enable Realtime in Neon.");
    }
    _realtime = buildRealtime(secret);
  }
  return _realtime;
}

export async function sealConversationsList(sessionId: string): Promise<unknown> {
  const db = getDb();
  const query = db
    .select({
      id: conversations.id,
      session_id: conversations.sessionId,
      title: conversations.title,
      question_category: conversations.questionCategory,
      sentiment_label: conversations.sentimentLabel,
      sentiment_source: conversations.sentimentSource,
      sentiment_confidence: conversations.sentimentConfidence,
      total_input_tokens: conversations.totalInputTokens,
      total_output_tokens: conversations.totalOutputTokens,
      total_cost_usd: conversations.totalCostUsd,
      created_at: conversations.createdAt,
      updated_at: conversations.updatedAt,
    })
    .from(conversations)
    .where(eq(conversations.sessionId, sessionId))
    .orderBy(desc(conversations.updatedAt))
    .limit(50);
  return getRealtimeInstance().seal({ query });
}

export async function sealConversationMessages(
  sessionId: string,
  conversationId: string,
): Promise<unknown> {
  const db = getDb();
  const query = db
    .select({
      id: messages.id,
      conversation_id: messages.conversationId,
      role: messages.role,
      content: messages.content,
      metadata_json: messages.metadataJson,
      feedback_label: messages.feedbackLabel,
      created_at: messages.createdAt,
    })
    .from(messages)
    .innerJoin(conversations, eq(conversations.id, messages.conversationId))
    .where(
      and(
        eq(conversations.sessionId, sessionId),
        eq(messages.conversationId, conversationId),
      ),
    )
    .orderBy(asc(messages.createdAt));
  return getRealtimeInstance().seal({ query });
}
