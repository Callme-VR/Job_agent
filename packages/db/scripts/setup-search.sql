-- Lakebase Search extensions & indexes for Alumnx Knowledge Base RAG (run with DATABASE_URL_UNPOOLED)
CREATE EXTENSION IF NOT EXISTS lakebase_vector CASCADE;
CREATE EXTENSION IF NOT EXISTS lakebase_text;

-- Vector ANN index (cosine similarity, matching `<=>` query operator)
CREATE INDEX IF NOT EXISTS kb_chunks_embedding_ann
  ON kb_chunks USING lakebase_ann (embedding vector_cosine_ops);

-- BM25 full-text index (matches `<@>` operator + `to_bm25query`)
CREATE INDEX IF NOT EXISTS kb_chunks_content_bm25
  ON kb_chunks USING lakebase_bm25 (content_tsv)
  WITH (k1 = 1.2, b = 0.75);
