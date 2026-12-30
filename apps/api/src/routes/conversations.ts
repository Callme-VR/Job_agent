import {
  and,
  asc,
  conversations,
  currentTxId,
  desc,
  eq,
  getDb,
  llmUsageEvents,
  messages,
} from "@repo/db";
import { createConversationSchema } from "@repo/shared";
import { Hono } from "hono";
import {
  isRealtimeConfigured,
  sealConversationMessages,
  sealConversationsList,
} from "../lib/realtime.js";
import { resolveSessionId } from "../lib/session.js";

export const conversationsRouter = new Hono();

// List all conversations for the current session
conversationsRouter.get("/", async (c) => {
  const sessionId = resolveSessionId(c);
  const db = getDb();

  const rows = await db
    .select()
    .from(conversations)
    .where(eq(conversations.sessionId, sessionId))
    .orderBy(desc(conversations.updatedAt))
    .limit(50);

  return c.json({ conversations: rows });
});

// Create a new conversation
conversationsRouter.post("/", async (c) => {
  const sessionId = resolveSessionId(c);
  const body = await c.req.json().catch(() => ({}));
  const parsed = createConversationSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: "Invalid request body", details: parsed.error.flatten() }, 400);
  }

  const db = getDb();
  const [created] = await db
    .insert(conversations)
    .values({
      sessionId,
      title: parsed.data.title ?? "New conversation",
    })
    .returning({
      id: conversations.id,
      sessionId: conversations.sessionId,
      title: conversations.title,
      questionCategory: conversations.questionCategory,
      createdAt: conversations.createdAt,
      updatedAt: conversations.updatedAt,
      txid: currentTxId,
    });

  return c.json({ conversation: created }, 201);
});

// Seal a Neon Realtime live query for the user's conversation list
conversationsRouter.post("/live", async (c) => {
  const sessionId = resolveSessionId(c);
  if (!isRealtimeConfigured()) {
    return c.json({ error: "Neon Realtime is not configured on this environment." }, 503);
  }
  const sealed = await sealConversationsList(sessionId);
  return c.json(sealed);
});

// Load a conversation with full message history + query- and conversation-level token/cost breakdowns
conversationsRouter.get("/:id", async (c) => {
  const sessionId = resolveSessionId(c);
  const conversationId = c.req.param("id");
  const db = getDb();

  const [conversation] = await db
    .select()
    .from(conversations)
    .where(and(eq(conversations.id, conversationId), eq(conversations.sessionId, sessionId)))
    .limit(1);

  if (!conversation) {
    return c.json({ error: "Conversation not found." }, 404);
  }

  const threadMessages = await db
    .select()
    .from(messages)
    .where(eq(messages.conversationId, conversationId))
    .orderBy(asc(messages.createdAt));

  const usageEvents = await db
    .select()
    .from(llmUsageEvents)
    .where(eq(llmUsageEvents.conversationId, conversationId))
    .orderBy(asc(llmUsageEvents.createdAt));

  return c.json({
    conversation,
    messages: threadMessages,
    usageEvents,
  });
});

// Seal a Neon Realtime live query for a conversation's messages
conversationsRouter.post("/:id/live", async (c) => {
  const sessionId = resolveSessionId(c);
  const conversationId = c.req.param("id");
  if (!isRealtimeConfigured()) {
    return c.json({ error: "Neon Realtime is not configured on this environment." }, 503);
  }

  const db = getDb();
  const [exists] = await db
    .select({ id: conversations.id })
    .from(conversations)
    .where(and(eq(conversations.id, conversationId), eq(conversations.sessionId, sessionId)))
    .limit(1);

  if (!exists) {
    return c.json({ error: "Conversation not found." }, 404);
  }

  const sealed = await sealConversationMessages(sessionId, conversationId);
  return c.json(sealed);
});

// Delete a conversation (cascades messages, usage events, and resume rows)
conversationsRouter.delete("/:id", async (c) => {
  const sessionId = resolveSessionId(c);
  const conversationId = c.req.param("id");
  const db = getDb();

  const deleted = await db
    .delete(conversations)
    .where(and(eq(conversations.id, conversationId), eq(conversations.sessionId, sessionId)))
    .returning({ id: conversations.id, txid: currentTxId });

  if (deleted.length === 0) {
    return c.json({ error: "Conversation not found." }, 404);
  }

  return c.json({ deleted: true, id: conversationId, txid: deleted[0]?.txid });
});
