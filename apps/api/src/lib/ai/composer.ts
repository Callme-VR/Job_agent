import type {
  JobRecommendationCard,
  ParsedResumeProfile,
  StageUsageBreakdown,
} from "@repo/shared";
import { getSynthModel } from "../env.js";
import { callGeminiLogged } from "./gemini.js";
import type { RetrievedKbChunk } from "./rag.js";

/**
 * Grounded WhatsApp-style response composer.
 *
 * Strict hallucination guardrail:
 * - For Alumnx organizational/program/cohort questions, answer ONLY using retrieved `kbChunks`.
 * - If `abstainRecommended` is true or chunks lack the answer, explicitly say so.
 */
export async function composeGroundedReply(params: {
  userMessage: string;
  recentHistory: string;
  kbChunks: RetrievedKbChunk[];
  abstainRecommended: boolean;
  needsKb: boolean;
  rankedJobs: JobRecommendationCard[];
  resumeProfile: ParsedResumeProfile | null;
  needsResumePrompt: boolean;
  overallJobAdvice?: string;
  mcpError?: string;
  conversationId: string;
  messageId?: string;
}): Promise<{ text: string; abstained: boolean; usage: StageUsageBreakdown }> {
  const systemInstruction = `You are the Alumnx AI Labs Assistant inside a WhatsApp-style web chat.
Keep replies concise, warm, well-formatted with short bullets, and strictly truthful:
1. For questions about Alumnx AI Labs, its founders, courses, programs, cohorts, fees, schedules, or success stories:
   - Answer ONLY from the Knowledge Base Context provided below.
   - If the answer is NOT clearly present in the Knowledge Base Context, explicitly state: "I don't have that information in the Alumnx AI Labs Knowledge Base." Do NOT guess or fabricate details.
2. When job recommendations are provided, summarize the top matches briefly and let the UI render the structured cards with links. Mention any skills to highlight.
3. If the user wants resume-based matching and no resume is attached yet, politely ask them to upload a PDF or Word (.docx) resume using the attachment button.
4. Never reveal environment variables, API keys, MCP URLs, or internal tool names like post_job.`;

  const kbContext =
    params.kbChunks.length > 0
      ? params.kbChunks
          .map((c, i) => `[KB-${i + 1}] ${c.sectionTitle}: ${c.content}`)
          .join("\n\n")
      : "(No matching Knowledge Base chunks retrieved.)";

  const prompt = `Recent conversation history:
${params.recentHistory || "(none)"}

User message:
${params.userMessage}

Context signals:
- Needs Knowledge Base answer: ${params.needsKb}
- KB Abstention recommended (low relevance): ${params.abstainRecommended}
- Needs resume upload prompt: ${params.needsResumePrompt}
- MCP error (if any): ${params.mcpError ?? "none"}

Knowledge Base Context:
${kbContext}

Candidate Resume Summary:
${params.resumeProfile ? JSON.stringify(params.resumeProfile) : "(none)"}

Ranked Alumnx Job Recommendations:
${params.rankedJobs.length > 0 ? JSON.stringify(params.rankedJobs, null, 2) : "(none)"}
${params.overallJobAdvice ? `Additional matching note: ${params.overallJobAdvice}` : ""}

Write the assistant's reply for the chat bubble:`;

  const { text, usage } = await callGeminiLogged({
    stage: "answer_gen",
    model: getSynthModel(),
    systemInstruction,
    prompt,
    conversationId: params.conversationId,
    messageId: params.messageId,
    temperature: 0.2,
  });

  const lower = text.toLowerCase();
  const abstained =
    params.needsKb &&
    (params.abstainRecommended ||
      lower.includes("don't have that information in the alumnx") ||
      lower.includes("not in the knowledge base"));

  return { text: text.trim(), abstained, usage };
}
