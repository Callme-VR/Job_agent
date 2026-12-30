import {
  and,
  conversations,
  desc,
  eq,
  getDb,
  gte,
  llmUsageEvents,
  lte,
  messages,
  sql,
} from "@repo/db";
import {
  analyticsQuerySchema,
  FEEDBACK_SOURCES,
  QUESTION_CATEGORIES,
  SENTIMENT_LABELS,
} from "@repo/shared";
import { Hono } from "hono";

export const analyticsRouter = new Hono();

function toPct(count: number, total: number): number {
  if (total <= 0) return 0;
  return Math.round((count / total) * 100);
}

/**
 * GET /api/analytics
 * Scope 3 Analytics Dashboard endpoint.
 * Clearly separates `human_provided` feedback from `ai_evaluated` sentiment.
 */
analyticsRouter.get("/", async (c) => {
  const parsed = analyticsQuerySchema.safeParse({
    from: c.req.query("from"),
    to: c.req.query("to"),
    limit: c.req.query("limit"),
  });
  if (!parsed.success) {
    return c.json({ error: "Invalid query params", details: parsed.error.flatten() }, 400);
  }

  const db = getDb();
  const limit = parsed.data.limit ?? 20;
  const convConditions = [];
  const usageConditions = [];

  if (parsed.data.from) {
    const fromDate = new Date(parsed.data.from);
    if (!Number.isNaN(fromDate.getTime())) {
      convConditions.push(gte(conversations.createdAt, fromDate));
      usageConditions.push(gte(llmUsageEvents.createdAt, fromDate));
    }
  }
  if (parsed.data.to) {
    const toDate = new Date(parsed.data.to);
    if (!Number.isNaN(toDate.getTime())) {
      convConditions.push(lte(conversations.createdAt, toDate));
      usageConditions.push(lte(llmUsageEvents.createdAt, toDate));
    }
  }

  const convWhere = convConditions.length > 0 ? and(...convConditions) : undefined;
  const usageWhere = usageConditions.length > 0 ? and(...usageConditions) : undefined;

  const [kpiRow] = await db
    .select({
      totalConversations: sql<number>`count(*)::int`,
      totalInputTokens: sql<number>`coalesce(sum(${conversations.totalInputTokens}), 0)::int`,
      totalOutputTokens: sql<number>`coalesce(sum(${conversations.totalOutputTokens}), 0)::int`,
      estimatedCostUsd: sql<number>`coalesce(sum(${conversations.totalCostUsd}), 0)::float8`,
    })
    .from(conversations)
    .where(convWhere);

  const [queryCountRow] = await db
    .select({ totalQueries: sql<number>`count(*)::int` })
    .from(messages)
    .where(eq(messages.role, "user"));

  const categoryRows = await db
    .select({
      category: conversations.questionCategory,
      count: sql<number>`count(*)::int`,
    })
    .from(conversations)
    .where(convWhere)
    .groupBy(conversations.questionCategory);

  const sentimentRows = await db
    .select({
      label: conversations.sentimentLabel,
      count: sql<number>`count(*)::int`,
    })
    .from(conversations)
    .where(convWhere)
    .groupBy(conversations.sentimentLabel);

  const sourceRows = await db
    .select({
      source: conversations.sentimentSource,
      count: sql<number>`count(*)::int`,
    })
    .from(conversations)
    .where(convWhere)
    .groupBy(conversations.sentimentSource);

  const stageRows = await db
    .select({
      stage: llmUsageEvents.stage,
      inputTokens: sql<number>`coalesce(sum(${llmUsageEvents.inputTokens}), 0)::int`,
      outputTokens: sql<number>`coalesce(sum(${llmUsageEvents.outputTokens}), 0)::int`,
      costUsd: sql<number>`coalesce(sum(${llmUsageEvents.estimatedCostUsd}), 0)::float8`,
    })
    .from(llmUsageEvents)
    .where(usageWhere)
    .groupBy(llmUsageEvents.stage);

  const trendRows = await db
    .select({
      date: sql<string>`to_char(${llmUsageEvents.createdAt} AT TIME ZONE 'UTC', 'YYYY-MM-DD')`,
      tokens: sql<number>`coalesce(sum(${llmUsageEvents.inputTokens} + ${llmUsageEvents.outputTokens}), 0)::int`,
      costUsd: sql<number>`coalesce(sum(${llmUsageEvents.estimatedCostUsd}), 0)::float8`,
    })
    .from(llmUsageEvents)
    .where(usageWhere)
    .groupBy(sql`to_char(${llmUsageEvents.createdAt} AT TIME ZONE 'UTC', 'YYYY-MM-DD')`)
    .orderBy(sql`to_char(${llmUsageEvents.createdAt} AT TIME ZONE 'UTC', 'YYYY-MM-DD')`);

  const recentConversations = await db
    .select()
    .from(conversations)
    .where(convWhere)
    .orderBy(desc(conversations.updatedAt))
    .limit(limit);

  const totalConversations = kpiRow?.totalConversations ?? 0;
  const catMap = new Map(categoryRows.map((r) => [r.category, r.count]));
  const sentMap = new Map(sentimentRows.map((r) => [r.label, r.count]));
  const srcMap = new Map(sourceRows.map((r) => [r.source, r.count]));

  const totalEvaluatedSentiment = Array.from(sentMap.entries())
    .filter(([label]) => Boolean(label))
    .reduce((acc, [, n]) => acc + n, 0);
  const totalSources = Array.from(srcMap.entries())
    .filter(([src]) => Boolean(src))
    .reduce((acc, [, n]) => acc + n, 0);

  return c.json({
    kpis: {
      totalConversations,
      totalQueries: queryCountRow?.totalQueries ?? 0,
      totalTokens: (kpiRow?.totalInputTokens ?? 0) + (kpiRow?.totalOutputTokens ?? 0),
      estimatedCostUsd: Number((kpiRow?.estimatedCostUsd ?? 0).toFixed(6)),
    },
    questionTypes: QUESTION_CATEGORIES.map((category) => {
      const count = catMap.get(category) ?? 0;
      return { category, count, percentage: toPct(count, totalConversations) };
    }),
    sentimentDistribution: SENTIMENT_LABELS.map((label) => {
      const count = sentMap.get(label) ?? 0;
      return { label, count, percentage: toPct(count, totalEvaluatedSentiment) };
    }),
    feedbackSources: FEEDBACK_SOURCES.map((source) => {
      const count = srcMap.get(source) ?? 0;
      return { source, count, percentage: toPct(count, totalSources) };
    }),
    costTrend: trendRows.map((r) => ({
      date: r.date,
      tokens: r.tokens,
      costUsd: Number(Number(r.costUsd).toFixed(6)),
    })),
    stageUsage: stageRows.map((r) => ({
      stage: r.stage,
      inputTokens: r.inputTokens,
      outputTokens: r.outputTokens,
      costUsd: Number(Number(r.costUsd).toFixed(6)),
    })),
    recentConversations: recentConversations.map((row) => ({
      id: row.id,
      title: row.title,
      questionCategory: row.questionCategory,
      sentimentLabel: row.sentimentLabel,
      sentimentSource: row.sentimentSource,
      sentimentConfidence: row.sentimentConfidence ? Number(row.sentimentConfidence) : null,
      totalInputTokens: row.totalInputTokens,
      totalOutputTokens: row.totalOutputTokens,
      totalCostUsd: Number(row.totalCostUsd),
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    })),
  });
});
