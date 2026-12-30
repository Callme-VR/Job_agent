export const QUESTION_CATEGORIES = [
  "Programs & Courses",
  "Job Opportunities",
  "Admission & Cohorts",
  "Career Guidance",
  "Others",
] as const;

export type QuestionCategory = (typeof QUESTION_CATEGORIES)[number];

export const SENTIMENT_LABELS = ["happy", "neutral", "not_happy"] as const;

export type SentimentLabel = (typeof SENTIMENT_LABELS)[number];

export const FEEDBACK_SOURCES = ["human_provided", "ai_evaluated"] as const;

export type FeedbackSource = (typeof FEEDBACK_SOURCES)[number];

export const LLM_STAGES = [
  "intent_route",
  "kb_embed",
  "resume_parse",
  "job_rerank",
  "answer_gen",
  "sentiment_eval",
] as const;

export type LlmStage = (typeof LLM_STAGES)[number];

// Strict MCP tool security guardrails (Alumnx Jobs portal)
export const ALLOWED_MCP_TOOLS = [
  "search_jobs_by_keyword",
  "search_jobs_by_resume",
] as const;

export type AllowedMcpTool = (typeof ALLOWED_MCP_TOOLS)[number];

export const BLOCKED_MCP_TOOLS = ["post_job"] as const;

// Resume upload safety limits
export const MAX_RESUME_BYTES = 4 * 1024 * 1024; // 4 MB
export const ALLOWED_RESUME_EXTENSIONS = [".pdf", ".docx"] as const;
export const ALLOWED_RESUME_MIME_TYPES = [
  "application/pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
] as const;
