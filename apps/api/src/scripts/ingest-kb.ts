import "dotenv/config";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { getDb, kbChunks } from "@repo/db";
import { embedTextsLogged } from "../lib/ai/gemini.js";

/**
 * Offline Knowledge Base ingestion script (Scope 1).
 *
 * Usage:
 *   bun --env-file=.env.local apps/api/src/scripts/ingest-kb.ts docs/kb/alumnx-kb.txt [--bm25-only]
 *
 * Security invariant:
 * - Ingest ONLY the public Alumnx Knowledge Base document.
 * - NEVER pass candidate resumes to this script.
 */

interface RawSection {
  sectionTitle: string;
  content: string;
}

function splitIntoSections(rawText: string, maxChars = 1100): RawSection[] {
  const lines = rawText.replace(/\r\n/g, "\n").split("\n");
  const sections: RawSection[] = [];
  let currentTitle = "Overview";
  let buffer: string[] = [];

  const flush = () => {
    const joined = buffer.join("\n").trim();
    if (!joined) {
      buffer = [];
      return;
    }
    if (joined.length <= maxChars) {
      sections.push({ sectionTitle: currentTitle, content: joined });
    } else {
      for (let i = 0; i < joined.length; i += maxChars - 140) {
        const slice = joined.slice(i, i + maxChars).trim();
        if (slice.length >= 40) {
          sections.push({ sectionTitle: currentTitle, content: slice });
        }
      }
    }
    buffer = [];
  };

  for (const rawLine of lines) {
    const line = rawLine.trimEnd();
    const mdHeading = line.match(/^#{1,4}\s+(.+)$/);
    const numberedHeading = line.trim().match(/^(\d+)\.\s{1,4}([A-Z][^\n]{2,80})$/);
    if (mdHeading?.[1]) {
      flush();
      currentTitle = mdHeading[1].trim();
      continue;
    }
    if (numberedHeading?.[1] && numberedHeading[2]) {
      flush();
      currentTitle = `${numberedHeading[1]}. ${numberedHeading[2].trim()}`;
      continue;
    }
    buffer.push(line);
  }
  flush();
  return sections;
}

async function main() {
  const args = process.argv.slice(2);
  const bm25OnlyFlag = args.includes("--bm25-only");
  const filePath = args.find((a) => !a.startsWith("--"));

  if (!filePath) {
    console.error("Usage: bun run ingest:kb <path-to-kb.txt|.md> [--bm25-only]");
    process.exit(1);
  }

  const rawText = await readFile(filePath, "utf8");
  const chunks = splitIntoSections(rawText);
  if (chunks.length === 0) {
    console.error("No non-empty chunks found in file.");
    process.exit(1);
  }

  console.log(`Prepared ${chunks.length} KB chunks from ${filePath}.`);

  let embeddings: Array<number[] | undefined> = [];
  let embedTokens = 0;
  let embedCost = 0;

  if (!bm25OnlyFlag) {
    try {
      const res = await embedTextsLogged(
        chunks.map((c) => `${c.sectionTitle}\n\n${c.content}`),
      );
      embeddings = res.embeddings;
      embedTokens = res.usage.inputTokens;
      embedCost = res.usage.estimatedCostUsd;
      console.log(`Generated ${embeddings.length} vector embeddings.`);
    } catch (err) {
      console.warn(
        "[ingest:kb] Embeddings unavailable; continuing with BM25/tsvector-only ingestion:",
        err instanceof Error ? err.message : String(err),
      );
    }
  } else {
    console.log("Running in --bm25-only mode (vector embeddings skipped for now).");
  }

  const db = getDb();
  let upserted = 0;
  for (let i = 0; i < chunks.length; i++) {
    const chunk = chunks[i]!;
    const embedding = embeddings[i] ?? null;
    const contentHash = createHash("sha256")
      .update(`${chunk.sectionTitle}:${chunk.content}`)
      .digest("hex");

    await db
      .insert(kbChunks)
      .values({
        docSource: "alumnx-kb",
        sectionTitle: chunk.sectionTitle,
        content: chunk.content,
        embedding,
        contentHash,
      })
      .onConflictDoUpdate({
        target: kbChunks.contentHash,
        set: embedding
          ? { embedding, sectionTitle: chunk.sectionTitle, content: chunk.content }
          : { sectionTitle: chunk.sectionTitle, content: chunk.content },
      });
    upserted += 1;
  }

  console.log(
    `Done. Upserted ${upserted} chunks into kb_chunks (withVectors=${embeddings.length > 0}, embedTokens=${embedTokens}, estCost=$${embedCost.toFixed(6)}).`,
  );
  process.exit(0);
}

main().catch((err) => {
  console.error("KB ingestion failed:", err);
  process.exit(1);
});
