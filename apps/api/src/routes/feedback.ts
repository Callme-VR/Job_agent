import { and, conversations, currentTxId, eq, getDb, messages } from "@repo/db";
import { feedbackRequestSchema } from "@repo/shared";
import { Hono } from "hono";
import { resolveSessionId } from "../lib/session.js";

export const feedbackRouter = new Hono();

/**
 * POST /api/feedback
 * Explicit user feedback (`happy` | `neutral` | `not_happy`).
 * Sets `sentiment_source = "human_provided"`, which AI evaluation can NEVER overwrite.
 */
feedbackRouter.post("/", async (c) => {
  const sessionId = resolveSessionId(c);
  const body = await c.req.json().catch(() => null);
  const parsed = feedbackRequestSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: "Invalid feedback payload", details: parsed.error.flatten() }, 400);
  }

  const db = getDb();
  const [conv] = await db
    .select({ id: conversations.id })
    .from(conversations)
    .where(
      and(
        eq(conversations.id, parsed.data.conversationId),
        eq(conversations.sessionId, sessionId),
      ),
    )
    .limit(1);

  if (!conv) {
    return c.json({ error: "Conversation not found." }, 404);
  }

  if (parsed.data.messageId) {
    await db
      .update(messages)
      .set({ feedbackLabel: parsed.data.feedback })
      .where(
        and(
          eq(messages.id, parsed.data.messageId),
          eq(messages.conversationId, conv.id),
        ),
      );
  }

  const [updated] = await db
    .update(conversations)
    .set({
      sentimentLabel: parsed.data.feedback,
      sentimentSource: "human_provided",
      sentimentConfidence: "1.000",
      sentimentReason: "Explicit feedback submitted by user.",
      updatedAt: new Date(),
    })
    .where(eq(conversations.id, conv.id))
    .returning({
      id: conversations.id,
      sentimentLabel: conversations.sentimentLabel,
      sentimentSource: conversations.sentimentSource,
      txid: currentTxId,
    });

  return c.json({
    saved: true,
    conversationId: updated?.id,
    sentimentLabel: updated?.sentimentLabel,
    sentimentSource: updated?.sentimentSource,
    txid: updated?.txid,
  });
});
