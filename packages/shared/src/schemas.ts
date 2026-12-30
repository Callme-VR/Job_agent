import { z } from "zod";
import {
  ALLOWED_MCP_TOOLS,
  QUESTION_CATEGORIES,
  SENTIMENT_LABELS,
} from "./constants.js";

export const createConversationSchema = z.object({
  title: z.string().trim().min(1).max(160).optional(),
});

export const chatRequestSchema = z.object({
  conversationId: z.string().uuid().optional(),
  message: z.string().trim().min(1).max(8000),
  resumeId: z.string().uuid().optional(),
  /** Optional explicit keyword query override for live job searches */
  jobKeywords: z.array(z.string().trim().min(1).max(80)).max(5).optional(),
});

export const feedbackRequestSchema = z.object({
  conversationId: z.string().uuid(),
  messageId: z.string().uuid().optional(),
  feedback: z.enum(SENTIMENT_LABELS),
});

export const analyticsQuerySchema = z.object({
  from: z.string().optional(),
  to: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
});

export const intentRouteSchema = z.object({
  category: z.enum(QUESTION_CATEGORIES),
  needsKb: z.boolean().default(false),
  needsJobs: z.boolean().default(false),
  needsResume: z.boolean().default(false),
  keywordQueries: z.array(z.string().trim().min(1).max(80)).max(4).default([]),
  reasoning: z.string().max(300).optional().default(""),
});

export const parsedResumeProfileSchema = z.object({
  skills: z.array(z.string().trim().min(1)).max(50).default([]),
  experienceYears: z.number().min(0).max(60).nullable().default(null),
  seniority: z.string().trim().max(60).nullable().default(null),
  targetRoles: z.array(z.string().trim().min(1)).max(15).default([]),
  domains: z.array(z.string().trim().min(1)).max(15).default([]),
  education: z.array(z.string().trim().min(1)).max(15).default([]),
  locations: z.array(z.string().trim().min(1)).max(15).default([]),
});

export const rerankedJobSchema = z.object({
  title: z.string().min(1),
  company: z.string().optional().default(""),
  location: z.string().min(1),
  workMode: z.string().optional(),
  experience: z.string().optional(),
  jobUrl: z.string().min(1),
  matchScore: z.number().min(0).max(100),
  fitReason: z.string().min(1).max(300),
  highlightSkills: z.array(z.string()).max(10).default([]),
  sourceTool: z.enum(ALLOWED_MCP_TOOLS),
});

export const rerankResponseSchema = z.object({
  jobs: z.array(rerankedJobSchema).max(10).default([]),
  overallAdvice: z.string().max(600).optional(),
});

export const sentimentEvalSchema = z.object({
  label: z.enum(SENTIMENT_LABELS),
  confidence: z.number().min(0).max(1).default(0.7),
  reason: z.string().max(300).optional().default(""),
});
