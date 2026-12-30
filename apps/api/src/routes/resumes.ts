import { and, conversations, eq, getDb, messages, resumes, sql } from "@repo/db";
import { Hono } from "hono";
import { extractResumeText, parseResumeProfile } from "../lib/ai/resume.js";
import { log } from "../lib/logger.js";
import { resolveSessionId } from "../lib/session.js";
import {
  createResumePresignedUrl,
  deleteResumeObject,
  uploadResumeObject,
  validateResumeFile,
} from "../lib/storage.js";

export const resumesRouter = new Hono();

/**
 * POST /api/resumes/upload
 * Multipart form-data: `file` (PDF or DOCX <= 4 MB), optional `conversationId`.
 * Stores raw file ONLY in private Neon Object Storage (`resumes`) and saves
 * metadata + extracted profile JSON in Lakebase Postgres.
 */
resumesRouter.post("/upload", async (c) => {
  const sessionId = resolveSessionId(c);
  const formData = await c.req.formData().catch(() => null);
  if (!formData) {
    return c.json({ error: "Expected multipart/form-data upload." }, 400);
  }

  const file = formData.get("file");
  if (!(file instanceof File)) {
    return c.json({ error: "Missing `file` field in upload." }, 400);
  }

  let validated;
  try {
    validated = await validateResumeFile(file);
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : "Invalid file." }, 400);
  }

  const db = getDb();
  const rawConvId = formData.get("conversationId");
  let conversationId = typeof rawConvId === "string" && rawConvId.trim() ? rawConvId.trim() : "";

  if (!conversationId) {
    const [created] = await db
      .insert(conversations)
      .values({
        sessionId,
        title: `Resume: ${validated.originalFilename}`,
        questionCategory: "Job Opportunities",
      })
      .returning({ id: conversations.id });
    if (!created) return c.json({ error: "Failed to create conversation." }, 500);
    conversationId = created.id;
  } else {
    const [existing] = await db
      .select({ id: conversations.id })
      .from(conversations)
      .where(and(eq(conversations.id, conversationId), eq(conversations.sessionId, sessionId)))
      .limit(1);
    if (!existing) return c.json({ error: "Conversation not found." }, 404);
  }

  // Extract text in Node.js (unpdf / mammoth)
  const extractedText = await extractResumeText(validated.buffer, validated.ext);
  if (extractedText.length < 20) {
    return c.json({ error: "Could not extract readable text from this resume." }, 422);
  }

  // Upload raw file to private Neon Object Storage
  const objectKey = await uploadResumeObject(sessionId, validated);

  // Extract structured profile via unified telemetry logger
  const { profile, usage } = await parseResumeProfile({
    extractedText,
    conversationId,
  });

  // Insert resume metadata + parsed JSON (never raw file bytes!)
  const [saved] = await db
    .insert(resumes)
    .values({
      conversationId,
      sessionId,
      objectKey,
      originalFilename: validated.originalFilename,
      mimeType: validated.mimeType,
      sizeBytes: validated.sizeBytes,
      parsedProfileJson: profile,
      extractedText,
    })
    .returning({
      id: resumes.id,
      conversationId: resumes.conversationId,
      originalFilename: resumes.originalFilename,
      mimeType: resumes.mimeType,
      sizeBytes: resumes.sizeBytes,
      parsedProfileJson: resumes.parsedProfileJson,
      createdAt: resumes.createdAt,
    });

  // Record attachment message + roll up parse token cost
  await db.insert(messages).values({
    conversationId,
    role: "user",
    content: `Uploaded resume: ${validated.originalFilename}`,
    metadataJson: { resumeId: saved?.id },
  });

  await db
    .update(conversations)
    .set({
      totalInputTokens: sql`${conversations.totalInputTokens} + ${usage.inputTokens}`,
      totalOutputTokens: sql`${conversations.totalOutputTokens} + ${usage.outputTokens}`,
      totalCostUsd: sql`${conversations.totalCostUsd} + ${usage.estimatedCostUsd}`,
      updatedAt: new Date(),
    })
    .where(eq(conversations.id, conversationId));

  log.ok("resume", `uploaded & parsed ${validated.originalFilename}`, {
    conv: conversationId.slice(0, 8),
    bytes: validated.sizeBytes,
    chars: extractedText.length,
    skills: profile.skills.length,
    roles: profile.targetRoles.length,
  });

  return c.json(
    {
      resume: saved,
      usage,
    },
    201,
  );
});

// Return a short-lived presigned GET URL for the owner's uploaded resume
resumesRouter.get("/:id", async (c) => {
  const sessionId = resolveSessionId(c);
  const resumeId = c.req.param("id");
  const db = getDb();

  const [row] = await db
    .select()
    .from(resumes)
    .where(and(eq(resumes.id, resumeId), eq(resumes.sessionId, sessionId)))
    .limit(1);

  if (!row) return c.json({ error: "Resume not found." }, 404);

  const downloadUrl = await createResumePresignedUrl(row.objectKey, 900);
  return c.json({
    id: row.id,
    originalFilename: row.originalFilename,
    mimeType: row.mimeType,
    sizeBytes: row.sizeBytes,
    parsedProfileJson: row.parsedProfileJson,
    downloadUrl,
    expiresInSeconds: 900,
    createdAt: row.createdAt,
  });
});

// Delete resume from both private Neon Object Storage and Lakebase Postgres
resumesRouter.delete("/:id", async (c) => {
  const sessionId = resolveSessionId(c);
  const resumeId = c.req.param("id");
  const db = getDb();

  const [row] = await db
    .select({ id: resumes.id, objectKey: resumes.objectKey })
    .from(resumes)
    .where(and(eq(resumes.id, resumeId), eq(resumes.sessionId, sessionId)))
    .limit(1);

  if (!row) return c.json({ error: "Resume not found." }, 404);

  await deleteResumeObject(row.objectKey);
  await db.delete(resumes).where(eq(resumes.id, row.id));

  return c.json({ deleted: true, id: row.id });
});
