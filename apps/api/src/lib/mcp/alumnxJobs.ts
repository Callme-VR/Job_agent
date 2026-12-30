import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { ALLOWED_MCP_TOOLS, type AllowedMcpTool } from "@repo/shared";
import { log } from "../logger.js";

/**
 * Alumnx Jobs MCP Server Client (SERVER SIDE ONLY — never import into `apps/web`).
 *
 * Security & evaluation guardrails:
 * - Reads personal server link from `process.env.ALUMNX_MCP_URL`.
 * - STRICT TOOL ALLOWLIST: `search_jobs_by_keyword` and `search_jobs_by_resume` ONLY.
 * - `post_job` is HARD-BLOCKED (creates real submissions on the live portal!).
 * - Results are NOT stored in a synced database jobs table — they are returned live
 *   for in-memory filtering, deduplication, and reranking.
 */

const ALLOWED_TOOL_SET = new Set<string>(ALLOWED_MCP_TOOLS);

export function assertAllowedMcpTool(toolName: string): asserts toolName is AllowedMcpTool {
  if (!ALLOWED_TOOL_SET.has(toolName)) {
    throw new Error(
      `Security guardrail blocked MCP tool "${toolName}". Allowed tools: ${ALLOWED_MCP_TOOLS.join(", ")}.`,
    );
  }
}

export interface RawMcpJob {
  title: string;
  company: string;
  location: string;
  workMode?: string;
  experience?: string;
  jobUrl: string;
  description?: string;
  skills?: string[];
  sourceTool: AllowedMcpTool;
}

async function withMcpClient<T>(fn: (client: Client) => Promise<T>): Promise<T> {
  const mcpUrl = process.env.ALUMNX_MCP_URL?.trim();
  if (!mcpUrl) {
    throw new Error(
      "ALUMNX_MCP_URL is not configured. Copy your personal MCP link from https://alumnx.com/jobs into env vars.",
    );
  }

  const client = new Client(
    { name: "alumnx-fde-agent", version: "0.1.0" },
    { capabilities: {} },
  );
  const transport = new StreamableHTTPClientTransport(new URL(mcpUrl));

  await client.connect(transport);
  try {
    return await fn(client);
  } finally {
    await client.close().catch(() => {});
  }
}

function extractTextContent(result: unknown): string {
  if (!result || typeof result !== "object") return "";
  const content = (result as { content?: unknown }).content;
  if (!Array.isArray(content)) return JSON.stringify(result);
  return content
    .map((part) => {
      if (part && typeof part === "object" && "text" in part) {
        return String((part as { text: unknown }).text);
      }
      return JSON.stringify(part);
    })
    .join("\n");
}

function normalizeJobsFromPayload(rawText: string, sourceTool: AllowedMcpTool): RawMcpJob[] {
  const trimmed = rawText.trim();
  if (!trimmed) return [];

  const toJob = (item: Record<string, unknown>): RawMcpJob | null => {
    const title = String(item.title ?? item.job_title ?? item.role ?? "").trim();
    const jobUrl = String(item.url ?? item.link ?? item.job_url ?? item.apply_url ?? "").trim();
    if (!title || !jobUrl) return null;

    const skillsRaw = item.skills ?? item.tags ?? item.required_skills;
    const skills = Array.isArray(skillsRaw)
      ? skillsRaw.map((s) => String(s).trim()).filter(Boolean)
      : undefined;

    const rawCompany = String(item.company ?? item.company_name ?? item.organization ?? "").trim();
    const rawLocation = String(item.location ?? item.city ?? "").trim();
    const rawMode = String(item.mode ?? item.work_mode ?? item.workMode ?? "").trim();
    const rawExp = String(item.experience ?? "").trim();

    return {
      title,
      company: rawCompany,
      location: rawLocation || "See job link",
      workMode: rawMode || undefined,
      experience: rawExp || undefined,
      jobUrl,
      description: item.description ? String(item.description).slice(0, 1500) : undefined,
      skills,
      sourceTool,
    };
  };

  try {
    const parsed = JSON.parse(trimmed) as unknown;
    const items = Array.isArray(parsed)
      ? parsed
      : parsed && typeof parsed === "object" && Array.isArray((parsed as { jobs?: unknown }).jobs)
        ? (parsed as { jobs: unknown[] }).jobs
        : parsed && typeof parsed === "object" && Array.isArray((parsed as { results?: unknown }).results)
          ? (parsed as { results: unknown[] }).results
          : [];
    return items
      .filter((x): x is Record<string, unknown> => Boolean(x && typeof x === "object"))
      .map(toJob)
      .filter((x): x is RawMcpJob => x !== null);
  } catch {
    // Parse BOTH Alumnx Jobs MCP markdown formats:
    //   Format A (search_jobs_by_resume):
    //     1. **Associate AI Engineer** at Cornerstone
    //        Experience: 0-2 yrs | Location: Hyderabad, India | Skills: Java, GO, Node.js, React.js
    //        Apply: https://alumnx.com/jobs/cb910800
    //   Format B (search_jobs_by_keyword):
    //     1. **Senior AI Engineer (Microsoft Security)**
    //        Mode: hybrid | Location: India | Experience: 6+ yrs
    //        Apply: https://alumnx.com/jobs/46653489
    const jobs: RawMcpJob[] = [];
    const blockRegex =
      /\d+\.\s+\*\*([^*]+)\*\*(?:\s+at\s+([^\r\n]+))?\s*([\s\S]*?)Apply:\s*(https?:\/\/[^\s)]+)/gi;
    let m: RegExpExecArray | null;
    while ((m = blockRegex.exec(trimmed)) !== null) {
      const title = (m[1] ?? "").trim();
      const headerCompany = (m[2] ?? "").trim();
      const details = (m[3] ?? "").replace(/\s+/g, " ").trim();
      const url = (m[4] ?? "").replace(/[.,;]+$/, "").trim();
      if (!title || !url) continue;

      const locMatch = details.match(/Location:\s*([^|]+)/i);
      const modeMatch = details.match(/Mode:\s*([^|]+)/i);
      const expMatch = details.match(/Experience:\s*([^|]+)/i);
      const companyMatch = details.match(/Company:\s*([^|]+)/i);
      const skillsMatch = details.match(/Skills:\s*([^|]+)/i);

      const company = headerCompany || companyMatch?.[1]?.trim() || "";
      const location = locMatch?.[1]?.trim() || "See job link";
      const workMode = modeMatch?.[1]?.trim() || undefined;
      const experience = expMatch?.[1]?.trim() || undefined;
      const skills = skillsMatch?.[1]
        ? skillsMatch[1]
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean)
        : undefined;

      jobs.push({
        title,
        company,
        location,
        workMode,
        experience,
        jobUrl: url,
        description: details || undefined,
        skills,
        sourceTool,
      });
    }

    if (jobs.length > 0) return jobs;

    // Generic line-by-line fallback if format changes in future
    const lines = trimmed.split("\n");
    const urlRegex = /(https?:\/\/[^\s)]+)/i;
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i] ?? "";
      const match = line.match(urlRegex);
      if (!match?.[1]) continue;
      const url = match[1].replace(/[.,;]+$/, "");
      const prevTitle = (lines[i - 2] ?? lines[i - 1] ?? "")
        .replace(/^\s*\d+\.\s*/, "")
        .replace(/\*\*/g, "")
        .trim();
      const inlineTitle = line
        .replace(urlRegex, "")
        .replace(/Apply:/gi, "")
        .replace(/[-–•*|[\]()]/g, " ")
        .trim();
      const title = (inlineTitle.length >= 4 ? inlineTitle : prevTitle).slice(0, 120);
      if (title.length >= 3) {
        jobs.push({
          title,
          company: "",
          location: "See job link",
          jobUrl: url,
          sourceTool,
        });
      }
    }
    return jobs;
  }
}

async function callAllowedTool(
  toolName: string,
  args: Record<string, unknown>,
): Promise<RawMcpJob[]> {
  assertAllowedMcpTool(toolName);
  const started = Date.now();
  try {
    const jobs = await withMcpClient(async (client) => {
      const result = await client.callTool({ name: toolName, arguments: args });
      const text = extractTextContent(result);
      const parsed = normalizeJobsFromPayload(text, toolName);
      if (parsed.length === 0 && text.trim().length > 0) {
        log.warn("mcp", `${toolName} returned text but 0 jobs parsed`, {
          chars: text.trim().length,
        });
      }
      return parsed;
    });
    const withCompany = jobs.filter((j) => Boolean(j.company.trim())).length;
    log.ok("mcp", `${toolName} succeeded`, {
      jobs: jobs.length,
      withCompany,
      ms: `${Date.now() - started}ms`,
    });
    return jobs;
  } catch (err) {
    log.errorBlock("mcp", err, {
      tool: toolName,
      ms: `${Date.now() - started}ms`,
    });
    throw err;
  }
}

export async function searchJobsByKeyword(keyword: string): Promise<RawMcpJob[]> {
  const clean = keyword.trim().slice(0, 80);
  if (!clean) return [];
  return callAllowedTool("search_jobs_by_keyword", { keyword: clean, topN: 10 });
}

export async function searchJobsByResume(resumeText: string): Promise<RawMcpJob[]> {
  const clean = resumeText.trim().slice(0, 8000);
  if (!clean) return [];
  return callAllowedTool("search_jobs_by_resume", { resumeText: clean, topN: 10 });
}

export function deduplicateJobs(jobs: RawMcpJob[]): RawMcpJob[] {
  const byUrl = new Map<string, RawMcpJob>();
  for (const job of jobs) {
    const key = job.jobUrl.trim().toLowerCase().replace(/\/$/, "");
    const existing = byUrl.get(key);
    if (!existing) {
      byUrl.set(key, job);
      continue;
    }
    // Prefer richer metadata (real company name, skills, experience, workMode)
    // and prefer `search_jobs_by_resume` as the attributed sourceTool when matched by resume.
    const merged: RawMcpJob = {
      title: existing.title || job.title,
      company: existing.company || job.company,
      location:
        existing.location && existing.location !== "See job link"
          ? existing.location
          : job.location,
      workMode: existing.workMode ?? job.workMode,
      experience: existing.experience ?? job.experience,
      jobUrl: existing.jobUrl,
      description:
        (job.description?.length ?? 0) > (existing.description?.length ?? 0)
          ? job.description
          : existing.description,
      skills:
        (existing.skills?.length ?? 0) >= (job.skills?.length ?? 0)
          ? existing.skills
          : job.skills,
      sourceTool:
        existing.sourceTool === "search_jobs_by_resume" ||
        job.sourceTool === "search_jobs_by_resume"
          ? "search_jobs_by_resume"
          : existing.sourceTool,
    };
    byUrl.set(key, merged);
  }
  return Array.from(byUrl.values());
}

export async function listAllowedAvailableTools(): Promise<string[]> {
  return withMcpClient(async (client) => {
    const list = await client.listTools();
    return list.tools
      .map((t) => t.name)
      .filter((name) => ALLOWED_TOOL_SET.has(name));
  });
}
