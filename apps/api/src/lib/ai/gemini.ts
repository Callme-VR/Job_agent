import { GoogleGenAI } from "@google/genai";
import { getDb, llmUsageEvents } from "@repo/db";
import {
  estimateCostUsd,
  type LlmStage,
  type StageUsageBreakdown,
} from "@repo/shared";
import type { z } from "zod";
import { getEmbeddingDimensions, getEmbeddingModel } from "../env.js";
import { log } from "../logger.js";

/**
 * Unified Google Gemini SDK (`@google/genai`) wrapper.
 * EVERY Gemini LLM & embedding call MUST pass through this module.
 *
 * Captures stage, model, input tokens, output tokens, estimated USD cost,
 * and latency_ms, and persists each call into `llm_usage_events`.
 */

let _genai: GoogleGenAI | null = null;
let _cachedApiKey = "";

function getGenAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error(
      "GEMINI_API_KEY is not configured. Add your Google Gemini API key to .env.local and redeploy.",
    );
  }

  if (_genai && _cachedApiKey === apiKey) return _genai;
  _genai = new GoogleGenAI({ apiKey });
  _cachedApiKey = apiKey;
  return _genai;
}

export interface LoggedCallParams {
  stage: LlmStage;
  model: string;
  systemInstruction?: string;
  prompt: string;
  conversationId?: string;
  messageId?: string;
  jsonMode?: boolean;
  temperature?: number;
}

export interface LoggedCallResult {
  text: string;
  usage: StageUsageBreakdown;
}

async function persistUsage(
  params: { conversationId?: string; messageId?: string },
  usage: StageUsageBreakdown,
): Promise<void> {
  if (!params.conversationId || !process.env.DATABASE_URL?.trim()) return;
  try {
    const db = getDb();
    await db.insert(llmUsageEvents).values({
      conversationId: params.conversationId,
      messageId: params.messageId ?? null,
      stage: usage.stage,
      model: usage.model,
      inputTokens: usage.inputTokens,
      outputTokens: usage.outputTokens,
      estimatedCostUsd: usage.estimatedCostUsd.toFixed(8),
      latencyMs: usage.latencyMs,
    });
  } catch (err) {
    log.warn("telemetry", "Failed to persist llm_usage_events row", {
      stage: usage.stage,
      err: err instanceof Error ? err.message : String(err),
    });
  }
}

export async function callGeminiLogged(params: LoggedCallParams): Promise<LoggedCallResult> {
  const client = getGenAiClient();
  const started = Date.now();
  const fallbackModel = process.env.GEMINI_FALLBACK_MODEL?.trim() || "gemini-3.1-flash-lite";
  const secondaryFallback = "gemini-3.5-flash-lite";
  const attempts: Array<{ model: string; waitMs: number }> = [
    { model: params.model, waitMs: 0 },
    { model: params.model, waitMs: 800 },
    ...(params.model !== fallbackModel ? [{ model: fallbackModel, waitMs: 400 }] : []),
    ...(params.model !== secondaryFallback && fallbackModel !== secondaryFallback
      ? [{ model: secondaryFallback, waitMs: 400 }]
      : []),
  ];

  let response: Awaited<ReturnType<typeof client.models.generateContent>> | undefined;
  let usedModel = params.model;
  let lastErr: unknown;

  for (const attempt of attempts) {
    if (attempt.waitMs > 0) {
      await new Promise((r) => setTimeout(r, attempt.waitMs));
    }
    try {
      response = await client.models.generateContent({
        model: attempt.model,
        contents: params.prompt,
        config: {
          systemInstruction: params.systemInstruction,
          temperature: params.temperature ?? 0.2,
          responseMimeType: params.jsonMode ? "application/json" : undefined,
        },
      });
      usedModel = attempt.model;
      break;
    } catch (err) {
      lastErr = err;
      const msg = err instanceof Error ? err.message : String(err);
      const isRetryableOrDeprecated =
        msg.includes("503") ||
        msg.includes("UNAVAILABLE") ||
        msg.includes("429") ||
        msg.includes("RESOURCE_EXHAUSTED") ||
        msg.includes("404") ||
        msg.includes("NOT_FOUND") ||
        msg.includes("high demand");
      if (!isRetryableOrDeprecated) {
        log.errorBlock("gemini", err, { stage: params.stage, model: attempt.model });
        throw err;
      }
      log.warn("gemini", `Retryable error on ${attempt.model}`, {
        stage: params.stage,
        reason: msg.slice(0, 120),
      });
    }
  }

  if (!response) {
    throw lastErr instanceof Error ? lastErr : new Error("Gemini request failed.");
  }

  const latencyMs = Date.now() - started;
  const inputTokens = response.usageMetadata?.promptTokenCount ?? 0;
  const outputTokens =
    (response.usageMetadata?.candidatesTokenCount ?? 0) +
    (response.usageMetadata?.thoughtsTokenCount ?? 0);
  const estimatedCostUsd = estimateCostUsd(usedModel, inputTokens, outputTokens);

  const usage: StageUsageBreakdown = {
    stage: params.stage,
    model: usedModel,
    inputTokens,
    outputTokens,
    estimatedCostUsd,
    latencyMs,
  };

  await persistUsage(
    { conversationId: params.conversationId, messageId: params.messageId },
    usage,
  );

  log.ok("gemini", `${params.stage} completed`, {
    model: usedModel,
    in: inputTokens,
    out: outputTokens,
    cost: `$${estimatedCostUsd.toFixed(6)}`,
    ms: `${latencyMs}ms`,
  });

  return {
    text: response.text ?? "",
    usage,
  };
}

export async function callGeminiJsonLogged<T>(
  params: Omit<LoggedCallParams, "jsonMode">,
  schema: z.ZodType<T>,
): Promise<{ data: T; usage: StageUsageBreakdown }> {
  const res = await callGeminiLogged({ ...params, jsonMode: true });
  const cleaned = res.text
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/, "");
  const parsed = JSON.parse(cleaned) as unknown;
  const validated = schema.parse(parsed);
  return { data: validated, usage: res.usage };
}

/**
 * Generates embeddings directly with the Google GenAI SDK (`embedContent`).
 * Matches the `vector(1024)` column in `kb_chunks` via `outputDimensionality`.
 */
export async function embedTextsLogged(
  inputs: string[],
  meta: { conversationId?: string; messageId?: string } = {},
): Promise<{ embeddings: number[][]; usage: StageUsageBreakdown }> {
  if (inputs.length === 0) {
    return {
      embeddings: [],
      usage: {
        stage: "kb_embed",
        model: getEmbeddingModel(),
        inputTokens: 0,
        outputTokens: 0,
        estimatedCostUsd: 0,
        latencyMs: 0,
      },
    };
  }

  const started = Date.now();
  const model = getEmbeddingModel();
  const dimensions = getEmbeddingDimensions();
  const client = getGenAiClient();

  const vectors: number[][] = [];
  for (const input of inputs) {
    const res = await client.models.embedContent({
      model,
      contents: input,
      config: { outputDimensionality: dimensions },
    });
    const values = res.embeddings?.[0]?.values;
    if (!values) throw new Error("Google Gemini embedContent returned an empty vector.");
    vectors.push(values);
  }

  const approxTokens = Math.ceil(inputs.join(" ").length / 4);
  const usage: StageUsageBreakdown = {
    stage: "kb_embed",
    model,
    inputTokens: approxTokens,
    outputTokens: 0,
    estimatedCostUsd: estimateCostUsd(model, approxTokens, 0),
    latencyMs: Date.now() - started,
  };

  await persistUsage(meta, usage);
  return { embeddings: vectors, usage };
}
