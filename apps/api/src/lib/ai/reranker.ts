import {
  rerankResponseSchema,
  type JobRecommendationCard,
  type ParsedResumeProfile,
  type StageUsageBreakdown,
} from "@repo/shared";
import { getSynthModel } from "../env.js";
import type { RawMcpJob } from "../mcp/alumnxJobs.js";
import { callGeminiJsonLogged } from "./gemini.js";

/**
 * Custom in-memory job filter & reranker.
 *
 * The Participant Guide explicitly notes that returning raw `search_jobs_by_resume`
 * results unchanged earns only basic marks. This module:
 * 1. Scores each deduplicated live MCP job on skill & role token overlap.
 * 2. Sends the top candidates to Gemini to compute final 0-100 match scores,
 *    concise fit reasons, and skills to highlight — preserving exact portal URLs.
 */

function preScoreJob(job: RawMcpJob, profile: ParsedResumeProfile | null): number {
  let score = job.sourceTool === "search_jobs_by_resume" ? 20 : 0;
  if (!profile) return score + 50;
  const haystack = `${job.title} ${job.company} ${job.location} ${job.workMode ?? ""} ${job.experience ?? ""} ${job.description ?? ""} ${(job.skills ?? []).join(" ")}`.toLowerCase();

  for (const skill of profile.skills) {
    if (skill.length >= 2 && haystack.includes(skill.toLowerCase())) score += 8;
  }
  for (const role of profile.targetRoles) {
    if (role.length >= 3 && job.title.toLowerCase().includes(role.toLowerCase())) score += 15;
  }
  for (const loc of profile.locations) {
    if (loc.length >= 3 && job.location.toLowerCase().includes(loc.toLowerCase())) score += 5;
  }
  if ((job.workMode ?? job.location).toLowerCase().includes("remote")) score += 4;
  return score;
}

export async function filterAndRerankJobs(params: {
  jobs: RawMcpJob[];
  userMessage: string;
  profile: ParsedResumeProfile | null;
  conversationId: string;
  messageId?: string;
  maxResults?: number;
}): Promise<{
  rankedJobs: JobRecommendationCard[];
  overallAdvice?: string;
  usage?: StageUsageBreakdown;
}> {
  const maxResults = params.maxResults ?? 5;
  if (params.jobs.length === 0) {
    return { rankedJobs: [] };
  }

  // Deterministic pre-filter keeps prompt small and token cost low
  const candidates = [...params.jobs]
    .map((job) => ({ job, pre: preScoreJob(job, params.profile) }))
    .sort((a, b) => b.pre - a.pre)
    .slice(0, 15)
    .map((x) => x.job);

  const systemInstruction = `You are a technical career advisor and job ranker for Alumnx AI Labs.
Evaluate the candidate profile against the live job listings from Alumnx Jobs.
Rules:
- Select up to ${maxResults} best-fitting jobs and sort highest matchScore first (0-100).
- Penalize big experience mismatches (e.g. a 1-2 yr developer is NOT a 90% match for an 8+ yr Principal role).
- NEVER invent or modify jobUrl — copy it EXACTLY from the provided candidate list.
- NEVER invent company names — leave company as "" if the input listing has "".
- Give a crisp 1-sentence fitReason grounded in real overlapping skills, experience, mode, and location.
- List 2-5 highlightSkills the candidate should emphasize when applying.
- Preserve sourceTool exactly from the input listing.

Return strictly valid JSON with EXACTLY these keys:
{"jobs":[{"title":"...","company":"","location":"...","jobUrl":"...","matchScore":85,"fitReason":"...","highlightSkills":["..."],"sourceTool":"search_jobs_by_resume"}],"overallAdvice":"..."}`;

  const prompt = `User query: ${params.userMessage}

Candidate profile:
${params.profile ? JSON.stringify(params.profile) : "No resume uploaded yet — rank strictly by relevance to the user query."}

Live job candidates from Alumnx Jobs MCP:
${JSON.stringify(candidates, null, 2)}`;

  const { data, usage } = await callGeminiJsonLogged(
    {
      stage: "job_rerank",
      model: getSynthModel(),
      systemInstruction,
      prompt,
      conversationId: params.conversationId,
      messageId: params.messageId,
      temperature: 0.1,
    },
    rerankResponseSchema,
  );

  // Enforce exact portal URL, title, company, location, mode, and experience from MCP
  // so the LLM can NEVER hallucinate or alter job links, titles, or company names.
  const byUrl = new Map(candidates.map((j) => [j.jobUrl, j]));
  const safeJobs = data.jobs
    .filter((j) => byUrl.has(j.jobUrl))
    .slice(0, maxResults)
    .map((j) => {
      const original = byUrl.get(j.jobUrl)!;
      return {
        ...j,
        title: original.title,
        company: original.company,
        location: original.location,
        workMode: original.workMode,
        experience: original.experience,
        jobUrl: original.jobUrl,
        sourceTool: original.sourceTool,
      };
    });

  return {
    rankedJobs: safeJobs,
    overallAdvice: data.overallAdvice,
    usage,
  };
}
