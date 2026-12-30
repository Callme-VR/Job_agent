export type QuestionCategory =
  | "Programs & Courses"
  | "Job Opportunities"
  | "Admission & Cohorts"
  | "Career Guidance"
  | "Others";

export type SentimentLabel = "happy" | "neutral" | "not_happy";
export type FeedbackSource = "human_provided" | "ai_evaluated";

export interface StageUsageItem {
  stage: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
  estimatedCostUsd: number;
  latencyMs: number;
}

export interface UsageBreakdown {
  inputTokens: number;
  outputTokens: number;
  estimatedCostUsd: number;
  stages: StageUsageItem[];
}

export interface JobCardItem {
  title: string;
  company: string;
  location: string;
  workMode?: string;
  experience?: string;
  jobUrl: string;
  matchScore: number;
  fitReason: string;
  highlightSkills: string[];
  sourceTool: "search_jobs_by_keyword" | "search_jobs_by_resume";
}

export interface MessageMetadata {
  citations?: Array<{ sectionTitle: string; docSource: string }>;
  abstained?: boolean;
  resumeId?: string;
  jobCards?: JobCardItem[];
  usage?: UsageBreakdown;
}

export interface ChatMessageRecord {
  id: string;
  conversationId: string;
  role: "user" | "assistant";
  content: string;
  metadataJson: MessageMetadata | null;
  feedbackLabel: SentimentLabel | null;
  createdAt: string;
}

export interface ConversationRecord {
  id: string;
  sessionId?: string;
  title: string;
  questionCategory: QuestionCategory;
  sentimentLabel: SentimentLabel | null;
  sentimentSource: FeedbackSource | null;
  sentimentConfidence: string | number | null;
  sentimentReason?: string | null;
  totalInputTokens: number;
  totalOutputTokens: number;
  totalCostUsd: string | number;
  createdAt: string;
  updatedAt: string;
}

export interface UsageEventRecord {
  id: string;
  conversationId: string;
  messageId: string | null;
  stage: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
  estimatedCostUsd: string | number;
  latencyMs: number;
  createdAt: string;
}

export interface UploadedResumeRecord {
  id: string;
  conversationId: string;
  originalFilename: string;
  mimeType: string;
  sizeBytes: number;
  parsedProfileJson: {
    skills: string[];
    experienceYears: number | null;
    seniority: string | null;
    targetRoles: string[];
    domains: string[];
    education: string[];
    locations: string[];
  };
  createdAt: string;
}

export interface ChatApiResponse {
  conversationId: string;
  messageId: string;
  txid?: string;
  reply: string;
  questionCategory: QuestionCategory;
  abstained: boolean;
  citations: Array<{ sectionTitle: string; docSource: string }>;
  jobCards: JobCardItem[];
  usage: {
    query: UsageBreakdown;
    conversation: {
      totalInputTokens: number;
      totalOutputTokens: number;
      totalCostUsd: number;
      messageCount: number;
    };
  };
}

export interface AnalyticsResponse {
  kpis: {
    totalConversations: number;
    totalQueries: number;
    totalTokens: number;
    estimatedCostUsd: number;
  };
  questionTypes: Array<{ category: string; count: number; percentage: number }>;
  sentimentDistribution: Array<{ label: SentimentLabel; count: number; percentage: number }>;
  feedbackSources: Array<{ source: FeedbackSource; count: number; percentage: number }>;
  costTrend: Array<{ date: string; tokens: number; costUsd: number }>;
  stageUsage: Array<{ stage: string; inputTokens: number; outputTokens: number; costUsd: number }>;
  recentConversations: ConversationRecord[];
}

export interface HealthResponse {
  ok: boolean;
  checks?: Record<string, { ok: boolean; detail?: string | string[] }>;
  services?: {
    postgresConfigured: boolean;
    objectStorageConfigured: boolean;
    geminiConfigured: boolean;
    activeLlmProvider: string;
    realtimeConfigured: boolean;
    alumnxMcpConfigured: boolean;
    neonBranch: string;
  };
}

async function parseJsonOrThrow<T>(res: Response): Promise<T> {
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const msg =
      (data && typeof data === "object" && "error" in data && String(data.error)) ||
      `Request failed (${res.status})`;
    throw new Error(msg);
  }
  return data as T;
}

export async function fetchHealth(): Promise<HealthResponse> {
  const res = await fetch("/api/health", { cache: "no-store" });
  return parseJsonOrThrow<HealthResponse>(res);
}

export async function listConversations(): Promise<{ conversations: ConversationRecord[] }> {
  const res = await fetch("/api/conversations", { cache: "no-store" });
  return parseJsonOrThrow(res);
}

export async function createConversation(title?: string): Promise<{ conversation: ConversationRecord }> {
  const res = await fetch("/api/conversations", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(title ? { title } : {}),
  });
  return parseJsonOrThrow(res);
}

export async function getConversationDetail(id: string): Promise<{
  conversation: ConversationRecord;
  messages: ChatMessageRecord[];
  usageEvents: UsageEventRecord[];
}> {
  const res = await fetch(`/api/conversations/${encodeURIComponent(id)}`, {
    cache: "no-store",
  });
  return parseJsonOrThrow(res);
}

export async function deleteConversation(id: string): Promise<{ deleted: boolean }> {
  const res = await fetch(`/api/conversations/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
  return parseJsonOrThrow(res);
}

export async function sendChatMessage(payload: {
  conversationId?: string;
  message: string;
  resumeId?: string;
}): Promise<ChatApiResponse> {
  const res = await fetch("/api/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow(res);
}

export async function uploadResume(
  file: File,
  conversationId?: string,
): Promise<{ resume: UploadedResumeRecord; usage: StageUsageItem }> {
  const form = new FormData();
  form.append("file", file);
  if (conversationId) form.append("conversationId", conversationId);

  const res = await fetch("/api/resumes/upload", {
    method: "POST",
    body: form,
  });
  return parseJsonOrThrow(res);
}

export async function getResumeDownloadUrl(id: string): Promise<{
  downloadUrl: string;
  originalFilename: string;
  expiresInSeconds: number;
}> {
  const res = await fetch(`/api/resumes/${encodeURIComponent(id)}`, {
    cache: "no-store",
  });
  return parseJsonOrThrow(res);
}

export async function deleteResume(id: string): Promise<{ deleted: boolean }> {
  const res = await fetch(`/api/resumes/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
  return parseJsonOrThrow(res);
}

export async function submitFeedback(payload: {
  conversationId: string;
  messageId?: string;
  feedback: SentimentLabel;
}): Promise<{ saved: boolean; sentimentLabel: SentimentLabel; sentimentSource: FeedbackSource }> {
  const res = await fetch("/api/feedback", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow(res);
}

export async function fetchAnalytics(params?: {
  from?: string;
  to?: string;
  limit?: number;
}): Promise<AnalyticsResponse> {
  const qs = new URLSearchParams();
  if (params?.from) qs.set("from", params.from);
  if (params?.to) qs.set("to", params.to);
  if (params?.limit) qs.set("limit", String(params.limit));
  const suffix = qs.toString() ? `?${qs.toString()}` : "";
  const res = await fetch(`/api/analytics${suffix}`, { cache: "no-store" });
  return parseJsonOrThrow(res);
}
