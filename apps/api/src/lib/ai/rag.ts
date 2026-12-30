import { getDb, kbChunks, sql } from "@repo/db";
import type { StageUsageBreakdown } from "@repo/shared";
import { embedTextsLogged } from "./gemini.js";

/**
 * Hybrid Knowledge Base retriever using Lakebase Search (`lakebase_vector` + `lakebase_text` BM25)
 * combined with Reciprocal Rank Fusion (RRF, k = 60).
 *
 * Security & grounding invariants:
 * - Queries ONLY `kb_chunks` (public Alumnx Knowledge Base Google Doc).
 * - NEVER contains candidate resumes.
 * - Exposes `abstainRecommended` when no sufficiently relevant chunk is found.
 */

export interface RetrievedKbChunk {
  id: string;
  docSource: string;
  sectionTitle: string;
  content: string;
  score: number;
}

const MIN_RRF_THRESHOLD = Number(process.env.KB_MIN_RRF_SCORE ?? "0.012");

export async function retrieveKbChunks(params: {
  query: string;
  conversationId: string;
  messageId?: string;
  limit?: number;
}): Promise<{
  chunks: RetrievedKbChunk[];
  abstainRecommended: boolean;
  usage: StageUsageBreakdown;
}> {
  const limit = params.limit ?? 6;
  const db = getDb();

  let queryVec: number[] | undefined;
  let usage: StageUsageBreakdown = {
    stage: "kb_embed",
    model: "bm25-fallback",
    inputTokens: 0,
    outputTokens: 0,
    estimatedCostUsd: 0,
    latencyMs: 0,
  };

  try {
    const embedRes = await embedTextsLogged([params.query], {
      conversationId: params.conversationId,
      messageId: params.messageId,
    });
    queryVec = embedRes.embeddings[0];
    usage = embedRes.usage;
  } catch (err) {
    console.warn("[rag] Query embedding unavailable, falling back to BM25:", err instanceof Error ? err.message : String(err));
  }

  if (!queryVec || queryVec.length === 0) {
    // BM25 full-text fallback via Lakebase Search (works even before vector embeddings are enabled)
    try {
      const bm25Res = await db.execute(sql`
        SELECT id, doc_source AS "docSource", section_title AS "sectionTitle", content, (-score)::float8 AS score
        FROM (
          SELECT
            id, doc_source, section_title, content,
            content_tsv <@> to_bm25query(
              to_tsvector('english', ${params.query}),
              'kb_chunks_content_bm25'::regclass
            ) AS score
          FROM kb_chunks
        ) AS keyword_scored
        WHERE score < 0
        ORDER BY score ASC, id
        LIMIT ${limit}
      `);
      const rows = (bm25Res.rows as unknown as RetrievedKbChunk[]).map((r) => ({
        ...r,
        score: Number(r.score ?? 0),
      }));
      return { chunks: rows, abstainRecommended: rows.length === 0, usage };
    } catch {
      const fallbackRows = await db
        .select({
          id: kbChunks.id,
          docSource: kbChunks.docSource,
          sectionTitle: kbChunks.sectionTitle,
          content: kbChunks.content,
          score: sql<number>`ts_rank(${kbChunks.contentTsv}, plainto_tsquery('english', ${params.query}))::float8`,
        })
        .from(kbChunks)
        .where(sql`${kbChunks.contentTsv} @@ plainto_tsquery('english', ${params.query})`)
        .orderBy(sql`ts_rank(${kbChunks.contentTsv}, plainto_tsquery('english', ${params.query})) DESC`)
        .limit(limit);
      return {
        chunks: fallbackRows.map((r) => ({ ...r, score: Number(r.score ?? 0) })),
        abstainRecommended: fallbackRows.length === 0,
        usage,
      };
    }
  }
  const vecLiteral = `[${queryVec.join(",")}]`;

  try {
    const result = await db.execute(sql`
      WITH vector_ranked AS (
        SELECT id, RANK() OVER (ORDER BY distance) AS rank
        FROM (
          SELECT id, embedding <=> ${vecLiteral}::vector AS distance
          FROM kb_chunks
          WHERE embedding IS NOT NULL
          ORDER BY distance
          FETCH FIRST 30 ROWS WITH TIES
        ) AS vector_candidates
      ),
      keyword_ranked AS (
        SELECT id, RANK() OVER (ORDER BY score) AS rank
        FROM (
          SELECT id, score
          FROM (
            SELECT
              id,
              content_tsv <@> to_bm25query(
                to_tsvector('english', ${params.query}),
                'kb_chunks_content_bm25'::regclass
              ) AS score
            FROM kb_chunks
          ) AS keyword_scored
          WHERE score < 0
          ORDER BY score, id
          LIMIT 30
        ) AS keyword_candidates
      )
      SELECT
        k.id,
        k.doc_source AS "docSource",
        k.section_title AS "sectionTitle",
        k.content,
        (COALESCE(1.0 / (60 + v.rank), 0) + COALESCE(1.0 / (60 + kw.rank), 0))::float8 AS score
      FROM kb_chunks AS k
      LEFT JOIN vector_ranked AS v ON v.id = k.id
      LEFT JOIN keyword_ranked AS kw ON kw.id = k.id
      WHERE v.id IS NOT NULL OR kw.id IS NOT NULL
      ORDER BY score DESC, k.id
      LIMIT ${limit}
    `);

    const chunks = (result.rows as unknown as RetrievedKbChunk[]).map((r) => ({
      id: r.id,
      docSource: r.docSource,
      sectionTitle: r.sectionTitle,
      content: r.content,
      score: Number(r.score ?? 0),
    }));

    const topScore = chunks[0]?.score ?? 0;
    return {
      chunks,
      abstainRecommended: chunks.length === 0 || topScore < MIN_RRF_THRESHOLD,
      usage,
    };
  } catch (err) {
    // Graceful fallback to standard PostgreSQL full-text search if Lakebase indexes aren't created yet
    console.warn("[rag] Lakebase hybrid query failed, falling back to basic tsvector:", err);
    const fallbackRows = await db
      .select({
        id: kbChunks.id,
        docSource: kbChunks.docSource,
        sectionTitle: kbChunks.sectionTitle,
        content: kbChunks.content,
        score: sql<number>`ts_rank(${kbChunks.contentTsv}, plainto_tsquery('english', ${params.query}))::float8`,
      })
      .from(kbChunks)
      .where(sql`${kbChunks.contentTsv} @@ plainto_tsquery('english', ${params.query})`)
      .orderBy(sql`ts_rank(${kbChunks.contentTsv}, plainto_tsquery('english', ${params.query})) DESC`)
      .limit(limit);

    return {
      chunks: fallbackRows.map((r) => ({ ...r, score: Number(r.score ?? 0) })),
      abstainRecommended: fallbackRows.length === 0,
      usage,
    };
  }
}
