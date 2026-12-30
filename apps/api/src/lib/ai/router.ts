import {
  intentRouteSchema,
  QUESTION_CATEGORIES,
  type StageUsageBreakdown,
} from "@repo/shared";
import { getFastModel } from "../env.js";
import { callGeminiJsonLogged } from "./gemini.js";

export interface RouteDecision {
  category: (typeof QUESTION_CATEGORIES)[number];
  needsKb: boolean;
  needsJobs: boolean;
  needsResume: boolean;
  keywordQueries: string[];
  reasoning: string;
}

export async function routeUserQuery(params: {
  message: string;
  hasResumeInConversation: boolean;
  recentHistory: string;
  conversationId: string;
  messageId?: string;
}): Promise<{ decision: RouteDecision; usage: StageUsageBreakdown }> {
  const systemInstruction = `You are an intent router for the Alumnx AI Labs WhatsApp-style assistant.
Classify the user's latest message into exactly one category:
${QUESTION_CATEGORIES.map((c) => `- ${c}`).join("\n")}

Decide which tools are needed:
- needsKb: true for questions about Alumnx AI Labs, founders, courses, programs, cohorts, success stories, applications, fees, schedules, or org info.
- needsJobs: true for finding jobs, job openings, matching a resume to roles, or asking about career opportunities on the Alumnx Jobs portal.
- needsResume: true if the user wants resume review/matching and no resume is uploaded yet, or wants skills tailored to their resume.
- keywordQueries: 0 to 4 SHORT job-search phrases (1-3 words, e.g. "AI Engineer", "Data Scientist") if needsJobs is true.

Return strictly valid JSON with EXACTLY these keys:
{"category":"...","needsKb":true,"needsJobs":false,"needsResume":false,"keywordQueries":[],"reasoning":"short reason"}`;

  const prompt = `Has resume already attached in this conversation: ${params.hasResumeInConversation}

Recent conversation context:
${params.recentHistory || "(none)"}

Latest user message:
${params.message}`;

  const { data, usage } = await callGeminiJsonLogged(
    {
      stage: "intent_route",
      model: getFastModel(),
      systemInstruction,
      prompt,
      conversationId: params.conversationId,
      messageId: params.messageId,
      temperature: 0,
    },
    intentRouteSchema,
  );

  return { decision: data, usage };
}
