"use client";

import * as React from "react";
import {
  CheckIcon,
  ChevronDownIcon,
  PauseIcon,
  PlayIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";

export type AgentActivityMode = "kb" | "jobs" | "resume";

interface AgentStep {
  id: string;
  label: string;
  detail: string;
  afterMs: number;
}

const STEPS_BY_MODE: Record<AgentActivityMode, AgentStep[]> = {
  kb: [
    {
      id: "route",
      label: "Understanding question",
      detail: "Routing intent and category",
      afterMs: 0,
    },
    {
      id: "kb-search",
      label: "Searching Alumnx Knowledge Base",
      detail: "Hybrid vector and BM25 lookup",
      afterMs: 900,
    },
    {
      id: "verify",
      label: "Checking source grounding",
      detail: "Verifying relevance before answering",
      afterMs: 2400,
    },
    {
      id: "compose",
      label: "Writing answer",
      detail: "Drafting reply from retrieved sections",
      afterMs: 3900,
    },
  ],
  jobs: [
    {
      id: "route",
      label: "Understanding question",
      detail: "Routing intent and job keywords",
      afterMs: 0,
    },
    {
      id: "kb-search",
      label: "Searching Alumnx Knowledge Base",
      detail: "Checking program context",
      afterMs: 900,
    },
    {
      id: "mcp-jobs",
      label: "Searching Alumnx Jobs MCP",
      detail: "Fetching live roles server-side",
      afterMs: 2200,
    },
    {
      id: "rerank",
      label: "Ranking best matches",
      detail: "Scoring skill and experience fit in memory",
      afterMs: 4200,
    },
    {
      id: "compose",
      label: "Writing answer",
      detail: "Summarizing top roles and fit notes",
      afterMs: 6200,
    },
  ],
  resume: [
    {
      id: "validate",
      label: "Validating resume file",
      detail: "Checking PDF or DOCX type and size",
      afterMs: 0,
    },
    {
      id: "extract",
      label: "Extracting resume text",
      detail: "Reading document contents",
      afterMs: 700,
    },
    {
      id: "store",
      label: "Saving to private storage",
      detail: "Uploading to Neon Object Storage",
      afterMs: 1800,
    },
    {
      id: "parse",
      label: "Analyzing skills and experience",
      detail: "Building structured candidate profile",
      afterMs: 3100,
    },
  ],
};

function formatElapsed(ms: number): string {
  const seconds = Math.max(0, ms / 1000);
  if (seconds < 10) return `${seconds.toFixed(1)}s`;
  return `${Math.round(seconds)}s`;
}

export function inferAgentMode(
  message: string,
  hasResume: boolean,
): AgentActivityMode {
  const lower = message.toLowerCase();
  const mentionsJobs =
    /\b(job|jobs|role|roles|opening|openings|hiring|hire|career|apply|intern|internship|engineer|developer|scientist|analyst|resume|cv|match|matches|matching|position|positions|vacancy|vacancies|opportunity|opportunities)\b/.test(
      lower,
    );
  if (mentionsJobs) return "jobs";
  if (hasResume && /\b(fit|suit|recommend|suggest|find|search|look)\b/.test(lower)) {
    return "jobs";
  }
  return "kb";
}

function AgentCadenceMark({ paused }: { paused: boolean }) {
  return (
    <span
      className={cn(
        "inline-flex h-4 w-5 shrink-0 items-center justify-center gap-[3px] text-foreground",
        paused && "agent-motion-paused",
      )}
      aria-hidden="true"
    >
      <span
        className="agent-cadence-dot size-[3.5px] rounded-full bg-current"
        style={{ animationDelay: "0ms" }}
      />
      <span
        className="agent-cadence-dot size-[3.5px] rounded-full bg-current"
        style={{ animationDelay: "160ms" }}
      />
      <span
        className="agent-cadence-dot size-[3.5px] rounded-full bg-current"
        style={{ animationDelay: "320ms" }}
      />
    </span>
  );
}

export function AgentActivity({
  mode,
  queryLabel,
  className,
}: {
  mode: AgentActivityMode;
  queryLabel?: string;
  className?: string;
}) {
  const steps = STEPS_BY_MODE[mode];
  const [elapsedMs, setElapsedMs] = React.useState(0);
  const [open, setOpen] = React.useState(true);
  const [paused, setPaused] = React.useState(false);

  React.useEffect(() => {
    const startedAt = Date.now();
    setElapsedMs(0);
    const id = window.setInterval(() => {
      setElapsedMs(Date.now() - startedAt);
    }, 120);
    return () => window.clearInterval(id);
  }, [mode]);

  let activeIndex = 0;
  for (let i = 0; i < steps.length; i++) {
    const step = steps[i];
    if (step && elapsedMs >= step.afterMs) activeIndex = i;
  }
  const activeStep = steps[activeIndex] ?? steps[0]!;
  const isFinalStep = activeIndex === steps.length - 1;

  return (
    <div
      className={cn(
        "flex w-full max-w-xl flex-col gap-2",
        paused && "agent-motion-paused",
        className,
      )}
      data-slot="agent-activity"
    >
      <Collapsible open={open} onOpenChange={setOpen} className="flex flex-col gap-1.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <CollapsibleTrigger
            render={
              <button
                type="button"
                className="group/activity inline-flex min-h-8 min-w-0 max-w-full items-center gap-2 rounded-lg px-1.5 py-1 text-left text-sm transition-colors outline-none hover:bg-muted/70 focus-visible:ring-2 focus-visible:ring-ring"
              />
            }
          >
            <AgentCadenceMark paused={paused} />
            <span
              key={activeStep.id}
              className="agent-step-enter min-w-0 truncate"
              role="status"
              aria-live="polite"
            >
              <span
                className={cn(
                  "font-medium text-foreground",
                  !paused && "shimmer",
                )}
              >
                {activeStep.label}
              </span>
            </span>
            <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
              {formatElapsed(elapsedMs)}
            </span>
            <ChevronDownIcon
              className="size-3.5 shrink-0 text-muted-foreground transition-transform duration-200 group-aria-expanded/activity:rotate-180"
              aria-hidden="true"
            />
          </CollapsibleTrigger>

          <button
            type="button"
            onClick={() => setPaused((p) => !p)}
            aria-pressed={paused}
            aria-label={paused ? "Resume indicator animation" : "Pause indicator animation"}
            className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors outline-none hover:bg-muted/70 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
          >
            {paused ? (
              <PlayIcon className="size-3.5" aria-hidden="true" />
            ) : (
              <PauseIcon className="size-3.5" aria-hidden="true" />
            )}
          </button>
        </div>

        <CollapsibleContent className="h-(--collapsible-panel-height) overflow-hidden transition-[height] duration-200 data-ending-style:h-0 data-starting-style:h-0">
          <ol
            className="ml-3 flex flex-col gap-1.5 border-l border-border pl-3.5 py-1"
            aria-label="Agent progress steps"
          >
            {steps.map((step, idx) => {
              const done = idx < activeIndex;
              const current = idx === activeIndex;
              return (
                <li
                  key={step.id}
                  style={{ animationDelay: `${idx * 40}ms` }}
                  className={cn(
                    "agent-row-in flex items-start gap-2 text-xs leading-snug transition-colors",
                    current
                      ? "text-foreground"
                      : done
                        ? "text-muted-foreground"
                        : "text-muted-foreground/55",
                  )}
                >
                  <span
                    className="mt-0.5 flex size-3.5 shrink-0 items-center justify-center"
                    aria-hidden="true"
                  >
                    {done ? (
                      <CheckIcon className="size-3 text-foreground/80" />
                    ) : current ? (
                      <span className="size-1.5 rounded-full bg-foreground" />
                    ) : (
                      <span className="size-1.5 rounded-full bg-muted-foreground/40" />
                    )}
                  </span>
                  <span className="flex min-w-0 flex-wrap items-baseline gap-x-1.5 gap-y-0.5">
                    <span className={cn(current && "font-medium")}>
                      {step.label}
                    </span>
                    {current || done ? (
                      <span className="text-[11px] text-muted-foreground">
                        {step.detail}
                      </span>
                    ) : null}
                  </span>
                </li>
              );
            })}
            {queryLabel ? (
              <li className="pt-0.5 pl-5 text-[11px] text-muted-foreground truncate">
                Working on: {queryLabel}
              </li>
            ) : null}
          </ol>
        </CollapsibleContent>
      </Collapsible>

      {/* Restrained drafting preview lines right where the assistant bubble will land */}
      <div
        className={cn(
          "flex flex-col gap-2 rounded-2xl bg-muted/60 px-3.5 py-3 transition-opacity duration-300",
          isFinalStep ? "opacity-100" : "opacity-80",
        )}
        aria-hidden="true"
      >
        <div
          className={cn(
            "h-2.5 w-4/5 rounded-full",
            paused ? "bg-muted-foreground/20" : "agent-line-sheen",
          )}
        />
        <div
          className={cn(
            "h-2.5 rounded-full transition-all duration-500",
            isFinalStep ? "w-3/5" : "w-2/5",
            paused ? "bg-muted-foreground/15" : "agent-line-sheen",
          )}
        />
      </div>
    </div>
  );
}
