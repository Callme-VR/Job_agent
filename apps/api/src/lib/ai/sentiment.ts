import { and, conversations, eq, getDb, sql } from "@repo/db";
import { sentimentEvalSchema } from "@repo/shared";
import { getFastModel } from "../env.js";
import { callGeminiJsonLogged } from "./gemini.js";

/**
 * Independent AI-based sentiment evaluation (Scope 3).
 *
 * CRITICAL INVARIANT:
 * - Only runs when `conversations.sentiment_source` is NOT `"human_provided"`.
 * - Atomic SQL guard (`IS DISTINCT FROM 'human_provided'`) handles NULL rows safely
 *   and prevents any race condition from overwriting an explicit human vote.
 */
export async function evaluateAndSaveAiSentiment(params: {
  conversationId: string;
  transcript: string;
  latestMessageId?: string;
}): Promise<void> {
  const db = getDb();

  const [existing] = await db
    .select({ sentimentSource: conversations.sentimentSource })
    .from(conversations)
    .where(eq(conversations.id, params.conversationId))
    .limit(1);

  if (!existing || existing.sentimentSource === "human_provided") {
    return;
  }

  const systemInstruction = `You evaluate user satisfaction in an AI assistant conversation.
Classify the user's likely sentiment as exactly one of:
- "happy" (satisfied, positive, appreciative, got helpful answer)
- "neutral" (matter-of-fact inquiry, mixed, or unclear)
- "not_happy" (frustrated, dissatisfied, repeated unresolved question, negative tone)
Also give confidence (0..1) and a brief 1-sentence reason.

Return strictly valid JSON with EXACTLY these keys:
{"label":"happy","confidence":0.85,"reason":"short reason"}`;

  const prompt = `Conversation transcript:\n${params.transcript.slice(-6000)}`;

  const { data } = await callGeminiJsonLogged(
    {
      stage: "sentiment_eval",
      model: getFastModel(),
      systemInstruction,
      prompt,
      conversationId: params.conversationId,
      messageId: params.latestMessageId,
      temperature: 0,
    },
    sentimentEvalSchema,
  );

  await db
    .update(conversations)
    .set({
      sentimentLabel: data.label,
      sentimentSource: "ai_evaluated",
      sentimentConfidence: data.confidence.toFixed(3),
      sentimentReason: data.reason,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(conversations.id, params.conversationId),
        sql`${conversations.sentimentSource} IS DISTINCT FROM 'human_provided'`,
      ),
    );
}
