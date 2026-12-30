import mammoth from "mammoth";
import { extractText, getDocumentProxy } from "unpdf";
import {
  parsedResumeProfileSchema,
  type ParsedResumeProfile,
  type StageUsageBreakdown,
} from "@repo/shared";
import { getFastModel } from "../env.js";
import { callGeminiJsonLogged } from "./gemini.js";

/**
 * Extracts plain text from PDF (`unpdf`) or DOCX (`mammoth`) buffers
 * purely in Node.js — no Python sidecar required.
 */
export async function extractResumeText(
  buffer: Buffer,
  ext: ".pdf" | ".docx",
): Promise<string> {
  if (ext === ".pdf") {
    const pdf = await getDocumentProxy(new Uint8Array(buffer));
    const { text } = await extractText(pdf, { mergePages: true });
    return (Array.isArray(text) ? text.join("\n") : text).trim();
  }

  const result = await mammoth.extractRawText({ buffer });
  return result.value.trim();
}

export async function parseResumeProfile(params: {
  extractedText: string;
  conversationId: string;
  messageId?: string;
}): Promise<{ profile: ParsedResumeProfile; usage: StageUsageBreakdown }> {
  const truncated = params.extractedText.slice(0, 12_000);

  const systemInstruction = `You are a precise resume analyzer.
Extract ONLY factual information present in the resume text below.
Return structured JSON matching the requested schema. Do not invent skills, degrees, or years of experience.

Return strictly valid JSON with EXACTLY these keys:
{"skills":["..."],"experienceYears":null,"seniority":null,"targetRoles":["..."],"domains":["..."],"education":["..."],"locations":["..."]}`;

  const prompt = `Analyze this resume and extract skills, total years of experience (null if unclear), seniority level (null if unclear), target roles, domains, education, and locations:

${truncated}`;

  const { data, usage } = await callGeminiJsonLogged(
    {
      stage: "resume_parse",
      model: getFastModel(),
      systemInstruction,
      prompt,
      conversationId: params.conversationId,
      messageId: params.messageId,
      temperature: 0,
    },
    parsedResumeProfileSchema,
  );

  return { profile: data, usage };
}
