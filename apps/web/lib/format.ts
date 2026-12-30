import type { FeedbackSource, SentimentLabel } from "./api";

export function formatTokens(count: number): string {
  if (!Number.isFinite(count) || count <= 0) return "0";
  if (count >= 1_000_000) return `${(count / 1_000_000).toFixed(2)}M`;
  if (count >= 1_000) return `${(count / 1_000).toFixed(1)}K`;
  return String(count);
}

export function formatUsd(amount: number | string): string {
  const n = Number(amount);
  if (!Number.isFinite(n) || n <= 0) return "$0.0000";
  if (n < 0.01) return `$${n.toFixed(5)}`;
  if (n < 1) return `$${n.toFixed(4)}`;
  return `$${n.toFixed(2)}`;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

export function formatShortDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString([], { month: "short", day: "numeric" });
}

export function formatDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString([], {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export function sentimentDisplay(label: SentimentLabel | null | undefined): string {
  if (label === "happy") return "Happy";
  if (label === "neutral") return "Neutral";
  if (label === "not_happy") return "Not happy";
  return "Pending";
}

export function sourceDisplay(source: FeedbackSource | null | undefined): string {
  if (source === "human_provided") return "Human Provided";
  if (source === "ai_evaluated") return "AI Evaluated";
  return "Not rated";
}

export function stageLabel(stage: string): string {
  const map: Record<string, string> = {
    intent_route: "Intent routing",
    kb_embed: "KB embedding",
    resume_parse: "Resume parsing",
    job_rerank: "Job ranking",
    answer_gen: "Reply generation",
    sentiment_eval: "Sentiment eval",
  };
  return map[stage] ?? stage;
}
