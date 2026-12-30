import { waitUntil } from "@neon/functions";
import {
  and,
  asc,
  conversations,
  currentTxId,
  desc,
  eq,
  getDb,
  messages,
  resumes,
  sql,
} from "@repo/db";
import {
  chatRequestSchema,
  type JobRecommendationCard,
  type StageUsageBreakdown,
} from "@repo/shared";
import { Hono } from "hono";
import { composeGroundedReply } from "../lib/ai/composer.js";
import { log } from "../lib/logger.js";
import { retrieveKbChunks, type RetrievedKbChunk } from "../lib/ai/rag.js";
import { filterAndRerankJobs } from "../lib/ai/reranker.js";
import { routeUserQuery } from "../lib/ai/router.js";
import { evaluateAndSaveAiSentiment } from "../lib/ai/sentiment.js";
import {
  deduplicateJobs,
  searchJobsByKeyword,
  searchJobsByResume,
  type RawMcpJob,
} from "../lib/mcp/alumnxJobs.js";
import { resolveSessionId } from "../lib/session.js";

export const chatRouter = new Hono();

chatRouter.post("/", async (c) => {
  const sessionId = resolveSessionId(c);
  const body = await c.req.json().catch(() => null);
  const parsed = chatRequestSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: "Invalid chat request", details: parsed.error.flatten() }, 400);
  }

  const db = getDb();
  let conversationId = parsed.data.conversationId;

  // Create or verify ownership of conversation
  if (!conversationId) {
    const title = parsed.data.message.slice(0, 64).trim() || "New conversation";
    const [created] = await db
      .insert(conversations)
      .values({ sessionId, title })
      .returning({ id: conversations.id });
    if (!created) return c.json({ error: "Failed to create conversation." }, 500);
    conversationId = created.id;
  } else {
    const [existing] = await db
      .select({ id: conversations.id })
      .from(conversations)
      .where(and(eq(conversations.id, conversationId), eq(conversations.sessionId, sessionId)))
      .limit(1);
    if (!existing) {
      return c.json({ error: "Conversation not found." }, 404);
    }
  }

  // Persist user message immediately
  const [userMsg] = await db
    .insert(messages)
    .values({
      conversationId,
      role: "user",
      content: parsed.data.message,
      metadataJson: parsed.data.resumeId ? { resumeId: parsed.data.resumeId } : undefined,
    })
    .returning({ id: messages.id });

  // Load recent conversation history for multi-turn memory
  const historyRows = await db
    .select({ role: messages.role, content: messages.content })
    .from(messages)
    .where(eq(messages.conversationId, conversationId))
    .orderBy(desc(messages.createdAt))
    .limit(12);

  const recentHistory = [...historyRows]
    .reverse()
    .map((m) => `${m.role === "user" ? "User" : "Assistant"}: ${m.content}`)
    .join("\n");

  // Load latest resume attached to this conversation (if any)
  const resumeRows = parsed.data.resumeId
    ? await db
        .select()
        .from(resumes)
        .where(and(eq(resumes.id, parsed.data.resumeId), eq(resumes.sessionId, sessionId)))
        .limit(1)
    : await db
        .select()
        .from(resumes)
        .where(and(eq(resumes.conversationId, conversationId), eq(resumes.sessionId, sessionId)))
        .orderBy(desc(resumes.createdAt))
        .limit(1);

  const activeResume = resumeRows[0] ?? null;
  const stageUsages: StageUsageBreakdown[] = [];

  // 1. Intent router & question category classification
  const routed = await routeUserQuery({
    message: parsed.data.message,
    hasResumeInConversation: Boolean(activeResume),
    recentHistory,
    conversationId,
    messageId: userMsg?.id,
  });
  stageUsages.push(routed.usage);
  const { decision } = routed;
  log.info("router", `category="${decision.category}"`, {
    kb: decision.needsKb,
    jobs: decision.needsJobs,
    resume: Boolean(activeResume),
    kw: decision.keywordQueries.length > 0 ? decision.keywordQueries : undefined,
  });

  // 2a. Knowledge Base hybrid search (Lakebase Search)
  let kbChunks: RetrievedKbChunk[] = [];
  let abstainRecommended = false;
  if (decision.needsKb) {
    const kbResult = await retrieveKbChunks({
      query: parsed.data.message,
      conversationId,
      messageId: userMsg?.id,
      limit: 6,
    });
    kbChunks = kbResult.chunks;
    abstainRecommended = kbResult.abstainRecommended;
    stageUsages.push(kbResult.usage);
    log.ok("rag", `retrieved ${kbChunks.length} KB chunks`, {
      topScore: kbChunks[0]?.score.toFixed(4) ?? "0",
      abstain: abstainRecommended,
    });
  }

  // 2b. Live server-side Alumnx Jobs MCP search + in-memory reranking (NO jobs DB table!)
  let rankedJobs: JobRecommendationCard[] = [];
  let overallJobAdvice: string | undefined;
  let mcpError: string | undefined;
  const wantsJobs = decision.needsJobs || (parsed.data.jobKeywords?.length ?? 0) > 0;

  if (wantsJobs) {
    try {
      const explicitKeywords = [
        ...(parsed.data.jobKeywords ?? []),
        ...decision.keywordQueries,
      ]
        .map((k) => k.trim())
        .filter(Boolean);

      const keywords = (
        explicitKeywords.length > 0
          ? explicitKeywords
          : (activeResume?.parsedProfileJson.targetRoles ?? []).map((k) => k.trim()).filter(Boolean)
      ).slice(0, 3);

      // Run search_jobs_by_resume FIRST so real company names & skills are always retrieved and preferred
      const labeledSearches: Array<{ tool: string; promise: Promise<RawMcpJob[]> }> = [];
      if (activeResume?.extractedText) {
        labeledSearches.push({
          tool: "search_jobs_by_resume",
          promise: searchJobsByResume(activeResume.extractedText),
        });
      }
      for (const kw of keywords) {
        labeledSearches.push({
          tool: `search_jobs_by_keyword(${kw})`,
          promise: searchJobsByKeyword(kw),
        });
      }

      const settled = await Promise.allSettled(labeledSearches.map((s) => s.promise));
      const rawJobs: RawMcpJob[] = [];
      const errors: string[] = [];
      settled.forEach((s, idx) => {
        const label = labeledSearches[idx]?.tool ?? "mcp";
        if (s.status === "fulfilled") {
          rawJobs.push(...s.value);
        } else {
          const msg = s.reason instanceof Error ? s.reason.message : String(s.reason);
          log.fail("mcp", `${label} rejected`, { reason: msg.slice(0, 180) });
          errors.push(`${label}: ${msg}`);
        }
      });

      if (rawJobs.length === 0 && errors.length > 0) {
        mcpError = errors.join(" | ");
      }

      const uniqueJobs = deduplicateJobs(rawJobs);
      if (uniqueJobs.length > 0) {
        const reranked = await filterAndRerankJobs({
          jobs: uniqueJobs,
          userMessage: parsed.data.message,
          profile: activeResume?.parsedProfileJson ?? null,
          conversationId,
          messageId: userMsg?.id,
          maxResults: 5,
        });
        rankedJobs = reranked.rankedJobs;
        overallJobAdvice = reranked.overallAdvice;
        if (reranked.usage) stageUsages.push(reranked.usage);
        log.ok("rerank", `ranked ${rankedJobs.length}/${uniqueJobs.length} jobs`, {
          withCompany: rankedJobs.filter((j) => Boolean(j.company.trim())).length,
          fromResume: rankedJobs.filter((j) => j.sourceTool === "search_jobs_by_resume").length,
        });
      }
    } catch (err) {
      mcpError = err instanceof Error ? err.message : "Failed to query Alumnx Jobs MCP.";
      log.errorBlock("mcp", err);
    }
  }

  // 3. Grounded response composition
  const composed = await composeGroundedReply({
    userMessage: parsed.data.message,
    recentHistory,
    kbChunks,
    abstainRecommended,
    needsKb: decision.needsKb,
    rankedJobs,
    resumeProfile: activeResume?.parsedProfileJson ?? null,
    needsResumePrompt: decision.needsResume && !activeResume,
    overallJobAdvice,
    mcpError,
    conversationId,
    messageId: userMsg?.id,
  });
  stageUsages.push(composed.usage);

  const queryInputTokens = stageUsages.reduce((acc, s) => acc + s.inputTokens, 0);
  const queryOutputTokens = stageUsages.reduce((acc, s) => acc + s.outputTokens, 0);
  const queryCostUsd = Number(
    stageUsages.reduce((acc, s) => acc + s.estimatedCostUsd, 0).toFixed(8),
  );

  // Persist assistant reply + lightweight job cards snapshot (for cross-session history)
  const [assistantMsg] = await db
    .insert(messages)
    .values({
      conversationId,
      role: "assistant",
      content: composed.text,
      metadataJson: {
        citations: kbChunks.map((ch) => ({
          sectionTitle: ch.sectionTitle,
          docSource: ch.docSource,
        })),
        abstained: composed.abstained,
        resumeId: activeResume?.id,
        jobCards: rankedJobs.length > 0 ? rankedJobs : undefined,
        usage: {
          inputTokens: queryInputTokens,
          outputTokens: queryOutputTokens,
          estimatedCostUsd: queryCostUsd,
          stages: stageUsages,
        },
      },
    })
    .returning({
      id: messages.id,
      content: messages.content,
      metadataJson: messages.metadataJson,
      createdAt: messages.createdAt,
      txid: currentTxId,
    });

  // Roll up conversation-level totals atomically
  const [updatedConv] = await db
    .update(conversations)
    .set({
      questionCategory: decision.category,
      totalInputTokens: sql`${conversations.totalInputTokens} + ${queryInputTokens}`,
      totalOutputTokens: sql`${conversations.totalOutputTokens} + ${queryOutputTokens}`,
      totalCostUsd: sql`${conversations.totalCostUsd} + ${queryCostUsd}`,
      updatedAt: new Date(),
    })
    .where(eq(conversations.id, conversationId))
    .returning({
      totalInputTokens: conversations.totalInputTokens,
      totalOutputTokens: conversations.totalOutputTokens,
      totalCostUsd: conversations.totalCostUsd,
    });

  // 4. Async AI-based sentiment evaluation (safe on Neon Functions via waitUntil)
  const transcriptForEval = `${recentHistory}\nAssistant: ${composed.text}`;
  const evalPromise = evaluateAndSaveAiSentiment({
    conversationId,
    transcript: transcriptForEval,
    latestMessageId: assistantMsg?.id,
  }).catch((err) => {
    log.errorBlock("sentiment", err, { conv: conversationId.slice(0, 8) });
  });
  waitUntil(evalPromise);

  log.ok("chat", "turn finished", {
    conv: conversationId.slice(0, 8),
    abstained: composed.abstained,
    jobs: rankedJobs.length,
    tokens: `${queryInputTokens}/${queryOutputTokens}`,
    cost: `$${queryCostUsd.toFixed(6)}`,
  });

  // Return full query- & conversation-level breakdown
  const allMessages = await db
    .select({ id: messages.id })
    .from(messages)
    .where(eq(messages.conversationId, conversationId))
    .orderBy(asc(messages.createdAt));

  return c.json({
    conversationId,
    messageId: assistantMsg?.id,
    txid: assistantMsg?.txid,
    reply: composed.text,
    questionCategory: decision.category,
    abstained: composed.abstained,
    citations: kbChunks.map((ch) => ({
      sectionTitle: ch.sectionTitle,
      docSource: ch.docSource,
    })),
    jobCards: rankedJobs,
    usage: {
      query: {
        inputTokens: queryInputTokens,
        outputTokens: queryOutputTokens,
        estimatedCostUsd: queryCostUsd,
        stages: stageUsages,
      },
      conversation: {
        totalInputTokens: updatedConv?.totalInputTokens ?? queryInputTokens,
        totalOutputTokens: updatedConv?.totalOutputTokens ?? queryOutputTokens,
        totalCostUsd: Number(updatedConv?.totalCostUsd ?? queryCostUsd),
        messageCount: allMessages.length,
      },
    },
  });
});
