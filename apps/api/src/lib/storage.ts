import { randomUUID } from "node:crypto";
import { extname } from "node:path";
import { Files } from "files-sdk";
import { neon } from "files-sdk/neon";
import {
  ALLOWED_RESUME_EXTENSIONS,
  ALLOWED_RESUME_MIME_TYPES,
  MAX_RESUME_BYTES,
} from "@repo/shared";
import { getStorageBucketName } from "./env.js";

/**
 * Neon Object Storage wrapper for candidate resumes (private bucket: `resumes`).
 *
 * Security invariants:
 * - Bucket MUST remain `private` (resumes contain PII).
 * - Validates extension, MIME type, file size (<= 4 MB), AND magic bytes.
 * - Uses non-guessable keys: `resumes/<sessionId>/<uuid>.<pdf|docx>`.
 * - Raw PDF/DOCX bytes NEVER enter PostgreSQL.
 */

let _files: Files | null = null;

function getFilesClient(): Files {
  if (!_files) {
    _files = new Files({
      adapter: neon({ bucket: getStorageBucketName() }),
    });
  }
  return _files;
}

export interface ValidatedResumeFile {
  ext: ".pdf" | ".docx";
  mimeType: string;
  originalFilename: string;
  sizeBytes: number;
  buffer: Buffer;
}

function hasPdfMagicBytes(buf: Buffer): boolean {
  // %PDF-
  return (
    buf.length >= 5 &&
    buf[0] === 0x25 &&
    buf[1] === 0x50 &&
    buf[2] === 0x44 &&
    buf[3] === 0x46 &&
    buf[4] === 0x2d
  );
}

function hasZipMagicBytes(buf: Buffer): boolean {
  // DOCX files are ZIP archives starting with PK\x03\x04
  return (
    buf.length >= 4 &&
    buf[0] === 0x50 &&
    buf[1] === 0x4b &&
    buf[2] === 0x03 &&
    buf[3] === 0x04
  );
}

export async function validateResumeFile(file: File): Promise<ValidatedResumeFile> {
  const originalFilename = file.name.trim().replace(/[^\w.\-() ]+/g, "_") || "resume";
  const ext = extname(originalFilename).toLowerCase();

  if (!ALLOWED_RESUME_EXTENSIONS.includes(ext as (typeof ALLOWED_RESUME_EXTENSIONS)[number])) {
    throw new Error("Unsupported file type. Upload a PDF (.pdf) or Word (.docx) resume.");
  }

  if (file.size === 0) {
    throw new Error("Uploaded file is empty.");
  }
  if (file.size > MAX_RESUME_BYTES) {
    throw new Error(`Resume exceeds maximum size of ${MAX_RESUME_BYTES / (1024 * 1024)} MB.`);
  }

  const mimeType = file.type.trim().toLowerCase();
  if (
    mimeType &&
    !ALLOWED_RESUME_MIME_TYPES.includes(mimeType as (typeof ALLOWED_RESUME_MIME_TYPES)[number]) &&
    mimeType !== "application/octet-stream"
  ) {
    throw new Error(`Unsupported MIME type "${mimeType}". Upload a PDF or DOCX file.`);
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  if (ext === ".pdf" && !hasPdfMagicBytes(buffer)) {
    throw new Error("File content does not match a valid PDF document.");
  }
  if (ext === ".docx" && !hasZipMagicBytes(buffer)) {
    throw new Error("File content does not match a valid DOCX document.");
  }

  const normalizedMime =
    ext === ".pdf"
      ? "application/pdf"
      : "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

  return {
    ext: ext as ".pdf" | ".docx",
    mimeType: normalizedMime,
    originalFilename,
    sizeBytes: buffer.byteLength,
    buffer,
  };
}

export async function uploadResumeObject(
  sessionId: string,
  validated: ValidatedResumeFile,
): Promise<string> {
  const safeSession = sessionId.replace(/[^a-zA-Z0-9_-]/g, "");
  const key = `resumes/${safeSession}/${randomUUID()}${validated.ext}`;
  const files = getFilesClient();

  await files.upload(key, validated.buffer, {
    contentType: validated.mimeType,
  });

  return key;
}

export async function createResumePresignedUrl(
  objectKey: string,
  expiresInSeconds = 900,
): Promise<string> {
  const files = getFilesClient();
  return files.url(objectKey, { expiresIn: expiresInSeconds });
}

export async function deleteResumeObject(objectKey: string): Promise<void> {
  const files = getFilesClient();
  await files.delete(objectKey);
}

export async function checkStorageHealth(): Promise<{ ok: boolean; error?: string }> {
  try {
    const files = getFilesClient();
    await files.list({ prefix: "resumes/" });
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}
