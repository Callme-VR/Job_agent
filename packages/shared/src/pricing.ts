// Central Google Gemini pricing map (USD per 1M tokens) used by callGeminiLogged().
// Verify against official Google AI pricing before final submission.

export interface ModelPricing {
  inputPer1M: number;
  outputPer1M: number;
}

export const MODEL_PRICING_USD_PER_1M: Record<string, ModelPricing> = {
  "gemini-2.5-flash": { inputPer1M: 0.3, outputPer1M: 2.5 },
  "gemini-2.5-pro": { inputPer1M: 1.25, outputPer1M: 10.0 },
  "gemini-3.1-flash-lite": { inputPer1M: 0.1, outputPer1M: 0.4 },
  "gemini-3.5-flash-lite": { inputPer1M: 0.1, outputPer1M: 0.4 },
  "gemini-embedding-001": { inputPer1M: 0.15, outputPer1M: 0 },
  "text-embedding-004": { inputPer1M: 0.025, outputPer1M: 0 },
};

export function estimateCostUsd(
  model: string,
  inputTokens: number,
  outputTokens: number,
): number {
  const pricing = MODEL_PRICING_USD_PER_1M[model] ?? {
    inputPer1M: 0.3,
    outputPer1M: 2.5,
  };

  const inputCost = (Math.max(0, inputTokens) / 1_000_000) * pricing.inputPer1M;
  const outputCost = (Math.max(0, outputTokens) / 1_000_000) * pricing.outputPer1M;
  return Number((inputCost + outputCost).toFixed(8));
}
