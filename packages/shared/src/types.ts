import type {
  AllowedMcpTool,
  FeedbackSource,
  LlmStage,
  QuestionCategory,
  SentimentLabel,
} from "./constants.js";

export interface StageUsageBreakdown {
  stage: LlmStage;
  model: string;
  inputTokens: number;
  outputTokens: number;
  estimatedCostUsd: number;
  latencyMs: number;
}

export interface UsageSummary {
  inputTokens: number;
  outputTokens: number;
  estimatedCostUsd: number;
  stages: StageUsageBreakdown[];
}

export interface JobRecommendationCard {
  title: string;
  company: string;
  location: string;
  workMode?: string;
  experience?: string;
  jobUrl: string;
  matchScore: number; // 0..100
  fitReason: string;
  highlightSkills: string[];
  sourceTool: AllowedMcpTool;
}

export interface ParsedResumeProfile {
  skills: string[];
  experienceYears: number | null;
  seniority: string | null;
  targetRoles: string[];
  domains: string[];
  education: string[];
  locations: string[];
}

export interface MessageMetadata {
  citations?: Array<{ sectionTitle: string; docSource: string }>;
  abstained?: boolean;
  resumeId?: string;
  jobCards?: JobRecommendationCard[];
  usage?: UsageSummary;
}

export interface ConversationSummary {
  id: string;
  title: string;
  questionCategory: QuestionCategory;
  sentimentLabel: SentimentLabel | null;
  sentimentSource: FeedbackSource | null;
  totalInputTokens: number;
  totalOutputTokens: number;
  totalCostUsd: number;
  createdAt: string;
  updatedAt: string;
}

export interface AnalyticsDashboardPayload {
  kpis: {
    totalConversations: number;
    totalQueries: number;
    totalTokens: number;
    estimatedCostUsd: number;
  };
  questionTypes: Array<{ category: QuestionCategory; count: number; percentage: number }>;
  sentimentDistribution: Array<{ label: SentimentLabel; count: number; percentage: number }>;
  feedbackSources: Array<{ source: FeedbackSource; count: number; percentage: number }>;
  costTrend: Array<{ date: string; tokens: number; costUsd: number }>;
  stageUsage: Array<{ stage: LlmStage; inputTokens: number; outputTokens: number; costUsd: number }>;
  recentConversations: ConversationSummary[];
}
