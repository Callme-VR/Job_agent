"use client";

import * as React from "react";
import {
  AlertCircleIcon,
  ArrowUpRightIcon,
  BookOpenTextIcon,
  DownloadIcon,
  FileTextIcon,
  FrownIcon,
  MehIcon,
  PaperclipIcon,
  SendIcon,
  SmileIcon,
  Trash2Icon,
  Loader2Icon,
} from "lucide-react";
import {
  deleteResume,
  getConversationDetail,
  getResumeDownloadUrl,
  sendChatMessage,
  submitFeedback,
  uploadResume,
  type ChatMessageRecord,
  type ConversationRecord,
  type JobCardItem,
  type SentimentLabel,
  type UploadedResumeRecord,
} from "@/lib/api";
import { useConversations } from "@/components/conversations-context";
import {
  formatBytes,
  formatTime,
  sentimentDisplay,
} from "@/lib/format";
import { cn } from "@/lib/utils";
import {
  AgentActivity,
  inferAgentMode,
  type AgentActivityMode,
} from "@/components/agent-activity";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  Attachment,
  AttachmentAction,
  AttachmentActions,
  AttachmentContent,
  AttachmentDescription,
  AttachmentMedia,
  AttachmentTitle,
} from "@/components/ui/attachment";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Bubble, BubbleContent } from "@/components/ui/bubble";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Empty,
  EmptyContent,
  EmptyHeader,
  EmptyTitle,
} from "@/components/ui/empty";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupTextarea,
} from "@/components/ui/input-group";
import {
  Message,
  MessageAvatar,
  MessageContent,
  MessageFooter,
} from "@/components/ui/message";
import {
  MessageScroller,
  MessageScrollerButton,
  MessageScrollerContent,
  MessageScrollerItem,
  MessageScrollerProvider,
  MessageScrollerViewport,
} from "@/components/ui/message-scroller";
import { Separator } from "@/components/ui/separator";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "@/components/ui/toast";
import {
  Trace,
  TraceCollapsible,
  TraceCollapsibleContent,
  TraceCollapsibleTrigger,
  TraceIcon,
  TraceLine,
  TraceTitle,
} from "@/components/ui/trace";

const MAX_RESUME_BYTES = 4 * 1024 * 1024;

const STARTER_PROMPTS = [
  "What programs does Alumnx AI Labs offer?",
  "When does the next cohort start?",
];

function SentimentIcon({ label }: { label: SentimentLabel | null | undefined }) {
  if (label === "happy") return <SmileIcon className="size-3.5" aria-hidden="true" />;
  if (label === "neutral") return <MehIcon className="size-3.5" aria-hidden="true" />;
  if (label === "not_happy") return <FrownIcon className="size-3.5" aria-hidden="true" />;
  return null;
}

function matchScoreStyle(score: number): { tier: string; className: string } {
  if (score >= 75) {
    return {
      tier: "Strong match",
      className: "border-emerald-600/30 bg-emerald-50 text-emerald-800",
    };
  }
  if (score >= 50) {
    return {
      tier: "Good match",
      className: "border-amber-600/30 bg-amber-50 text-amber-900",
    };
  }
  return {
    tier: "Partial match",
    className: "border-rose-600/30 bg-rose-50 text-rose-800",
  };
}

function JobCardList({ jobs }: { jobs: JobCardItem[] }) {
  if (jobs.length === 0) return null;
  return (
    <div className="flex w-full max-w-2xl flex-col gap-3 pt-1">
      {jobs.map((job) => {
        const roundedScore = Math.round(job.matchScore);
        const scoreStyle = matchScoreStyle(roundedScore);
        const companyName = job.company.trim();
        const metaParts = [job.location, job.workMode, job.experience].filter(
          (part): part is string => Boolean(part && part.trim()),
        );

        return (
          <Card key={`${job.jobUrl}-${job.title}`} size="sm" className="gap-3 py-3.5">
            <CardHeader className="px-4 pb-0">
              <div className="flex items-start justify-between gap-3">
                <div className="flex min-w-0 flex-col gap-1">
                  <CardTitle className="text-sm font-semibold leading-snug">
                    {job.title}
                  </CardTitle>
                  <CardDescription className="text-xs leading-snug">
                    {companyName ? (
                      <span className="font-semibold text-blue-700">
                        {companyName}
                      </span>
                    ) : null}
                    {companyName && metaParts.length > 0 ? " · " : null}
                    {metaParts.join(" · ")}
                  </CardDescription>
                </div>
                <Badge
                  variant="outline"
                  title={scoreStyle.tier}
                  aria-label={`${roundedScore}% ${scoreStyle.tier}`}
                  className={cn(
                    "shrink-0 px-2.5 py-0.5 font-medium leading-none tabular-nums",
                    scoreStyle.className,
                  )}
                >
                  {roundedScore}% match
                </Badge>
              </div>
            </CardHeader>
            <CardContent className="flex flex-col gap-2.5 px-4 pt-0">
              <p className="text-[13px] leading-relaxed text-muted-foreground">
                {job.fitReason}
              </p>
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex flex-wrap gap-1.5">
                  {job.highlightSkills.slice(0, 4).map((skill) => (
                    <Badge key={skill} variant="outline" className="text-[11px] font-normal leading-none">
                      {skill}
                    </Badge>
                  ))}
                </div>
                <Button
                  render={
                    <a href={job.jobUrl} target="_blank" rel="noreferrer" />
                  }
                  nativeButton={false}
                  variant="outline"
                  size="sm"
                  className="h-9 shrink-0 px-3"
                >
                  View job
                  <ArrowUpRightIcon data-icon="inline-end" aria-hidden="true" />
                </Button>
              </div>
              <span className="text-[11px] leading-none text-muted-foreground">
                Source: {job.sourceTool === "search_jobs_by_resume" ? "Resume search (MCP)" : "Keyword search (MCP)"}
              </span>
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}

export function ChatWorkspace() {
  const {
    conversations,
    activeId,
    loadingList,
    setActiveId,
    refreshConversations,
    upsertConversation,
    patchConversation,
  } = useConversations();

  const [activeConv, setActiveConv] = React.useState<ConversationRecord | null>(null);
  const [messages, setMessages] = React.useState<ChatMessageRecord[]>([]);
  const [activeResume, setActiveResume] = React.useState<UploadedResumeRecord | null>(null);

  const [loadingThread, setLoadingThread] = React.useState(false);
  const [chatError, setChatError] = React.useState<string | null>(null);

  const [draft, setDraft] = React.useState("");
  const [sending, setSending] = React.useState(false);
  const [uploading, setUploading] = React.useState(false);
  const [pendingMode, setPendingMode] = React.useState<AgentActivityMode>("kb");
  const [pendingLabel, setPendingLabel] = React.useState<string>("");
  const [freshMessageId, setFreshMessageId] = React.useState<string | null>(null);

  const fileInputRef = React.useRef<HTMLInputElement | null>(null);
  const lastLoadedIdRef = React.useRef<string | null>(null);

  const loadThread = React.useCallback(
    async (id: string, options?: { silent?: boolean }) => {
      const silent = Boolean(options?.silent);
      lastLoadedIdRef.current = id;
      if (!silent) {
        setLoadingThread(true);
        setActiveResume(null);
        setFreshMessageId(null);
      }
      setChatError(null);
      try {
        const data = await getConversationDetail(id);
        setActiveConv(data.conversation);
        setMessages(data.messages);
        upsertConversation(data.conversation);
      } catch (err) {
        setChatError(err instanceof Error ? err.message : "Could not open this conversation.");
      } finally {
        if (!silent) setLoadingThread(false);
      }
    },
    [upsertConversation],
  );

  // Sync active thread whenever the sidebar selects, creates, or deletes a conversation
  React.useEffect(() => {
    if (loadingList) return;
    if (!activeId) {
      if (conversations[0]) {
        setActiveId(conversations[0].id);
        return;
      }
      lastLoadedIdRef.current = null;
      setActiveConv(null);
      setMessages([]);
      setActiveResume(null);
      return;
    }
    if (lastLoadedIdRef.current === activeId) return;
    void loadThread(activeId);
  }, [activeId, loadingList, conversations, setActiveId, loadThread]);

  async function handleSend(textOverride?: string) {
    const content = (textOverride ?? draft).trim();
    if (!content || sending) return;

    setChatError(null);
    setPendingMode(inferAgentMode(content, Boolean(activeResume)));
    setPendingLabel(content.slice(0, 72));
    setSending(true);
    if (!textOverride) setDraft("");

    const tempId = `temp-user-${Date.now()}`;
    const optimisticUser: ChatMessageRecord = {
      id: tempId,
      conversationId: activeId ?? "pending",
      role: "user",
      content,
      metadataJson: activeResume ? { resumeId: activeResume.id } : null,
      feedbackLabel: null,
      createdAt: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, optimisticUser]);

    try {
      const res = await sendChatMessage({
        conversationId: activeId ?? undefined,
        message: content,
        resumeId: activeResume?.id,
      });

      setActiveId(res.conversationId);
      setFreshMessageId(res.messageId);
      await Promise.all([
        loadThread(res.conversationId, { silent: true }),
        refreshConversations(),
      ]);
    } catch (err) {
      setMessages((prev) => prev.filter((m) => m.id !== tempId));
      const msg = err instanceof Error ? err.message : "Message failed to send.";
      setChatError(msg);
      if (!textOverride) setDraft(content);
    } finally {
      setSending(false);
    }
  }

  async function handleResumeSelected(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    const lower = file.name.toLowerCase();
    if (!lower.endsWith(".pdf") && !lower.endsWith(".docx")) {
      toast.add({
        type: "error",
        title: "Unsupported file type",
        description: "Upload a PDF (.pdf) or Word (.docx) resume.",
      });
      return;
    }

    if (file.size > MAX_RESUME_BYTES) {
      toast.add({
        type: "error",
        title: "File too large",
        description: "Resume files must be 4 MB or smaller.",
      });
      return;
    }

    setPendingMode("resume");
    setPendingLabel(file.name);
    setUploading(true);
    setChatError(null);
    try {
      const result = await uploadResume(file, activeId ?? undefined);
      setActiveResume(result.resume);
      setActiveId(result.resume.conversationId);
      await Promise.all([
        loadThread(result.resume.conversationId, { silent: true }),
        refreshConversations(),
      ]);
      toast.add({
        type: "success",
        title: "Resume analyzed",
        description: `Stored privately in Neon Object Storage (${formatBytes(result.resume.sizeBytes)}).`,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Resume upload failed.";
      setChatError(msg);
      toast.add({ type: "error", title: "Upload failed", description: msg });
    } finally {
      setUploading(false);
    }
  }

  async function handleDownloadResume(resumeId: string) {
    try {
      const data = await getResumeDownloadUrl(resumeId);
      window.open(data.downloadUrl, "_blank", "noopener,noreferrer");
    } catch (err) {
      toast.add({
        type: "error",
        title: "Download failed",
        description: err instanceof Error ? err.message : "Could not generate download link.",
      });
    }
  }

  async function handleRemoveResume(resumeId: string) {
    try {
      await deleteResume(resumeId);
      setActiveResume(null);
      toast.add({
        type: "success",
        title: "Resume deleted",
        description: "Removed from Neon Object Storage and PostgreSQL.",
      });
    } catch (err) {
      toast.add({
        type: "error",
        title: "Delete failed",
        description: err instanceof Error ? err.message : "Could not delete resume.",
      });
    }
  }

  async function handleFeedback(messageId: string, feedback: SentimentLabel) {
    if (!activeId) return;
    try {
      const res = await submitFeedback({
        conversationId: activeId,
        messageId,
        feedback,
      });
      setMessages((prev) =>
        prev.map((m) => (m.id === messageId ? { ...m, feedbackLabel: feedback } : m)),
      );
      setActiveConv((prev) =>
        prev
          ? {
              ...prev,
              sentimentLabel: res.sentimentLabel,
              sentimentSource: res.sentimentSource,
            }
          : prev,
      );
      patchConversation(activeId, {
        sentimentLabel: res.sentimentLabel,
        sentimentSource: res.sentimentSource,
      });
      toast.add({
        type: "success",
        title: "Feedback saved",
        description: `Recorded as ${sentimentDisplay(feedback)} (Human Provided).`,
      });
    } catch (err) {
      toast.add({
        type: "error",
        title: "Could not save feedback",
        description: err instanceof Error ? err.message : "Try again.",
      });
    }
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden bg-background">
      {/* Chat top bar */}
      <header className="flex h-14 shrink-0 items-center justify-between gap-2 border-b bg-card/80 px-4 sm:px-5">
        <div className="flex min-w-0 items-center gap-2.5">
          <SidebarTrigger
            className="size-10 shrink-0 md:size-8"
            aria-label="Toggle navigation sidebar"
          />
          <Separator orientation="vertical" className="hidden h-5 self-center! sm:block" />
          <Avatar className="size-8 shrink-0">
            <AvatarFallback className="bg-primary text-xs font-semibold text-primary-foreground">
              AX
            </AvatarFallback>
          </Avatar>
          <h1 className="min-w-0 truncate font-heading text-sm font-semibold leading-none">
            {activeConv ? activeConv.title : "New conversation"}
          </h1>
        </div>
      </header>

      {/* Active resume strip (if uploaded in this session) */}
      {activeResume ? (
        <div className="shrink-0 border-b bg-muted/40 px-4 py-2.5 sm:px-5">
          <div className="mx-auto w-full max-w-4xl">
            <Attachment state="done" size="sm" className="w-full justify-between">
              <AttachmentMedia variant="icon">
                <FileTextIcon aria-hidden="true" />
              </AttachmentMedia>
              <AttachmentContent>
                <AttachmentTitle>{activeResume.originalFilename}</AttachmentTitle>
                <AttachmentDescription>
                  Private storage · {formatBytes(activeResume.sizeBytes)} ·{" "}
                  {activeResume.parsedProfileJson.skills.length} skills extracted
                </AttachmentDescription>
              </AttachmentContent>
              <AttachmentActions className="gap-1 pr-1">
                <AttachmentAction
                  size="icon-sm"
                  aria-label="Download uploaded resume"
                  onClick={() => void handleDownloadResume(activeResume.id)}
                >
                  <DownloadIcon aria-hidden="true" />
                </AttachmentAction>
                <AttachmentAction
                  size="icon-sm"
                  aria-label="Delete uploaded resume"
                  onClick={() => void handleRemoveResume(activeResume.id)}
                >
                  <Trash2Icon aria-hidden="true" />
                </AttachmentAction>
              </AttachmentActions>
            </Attachment>
          </div>
        </div>
      ) : null}

        {/* Error alert */}
        {chatError ? (
          <div className="shrink-0 px-3 pt-3 sm:px-4">
            <Alert variant="destructive">
              <AlertCircleIcon aria-hidden="true" />
              <AlertTitle>Request could not finish</AlertTitle>
              <AlertDescription>{chatError}</AlertDescription>
            </Alert>
          </div>
        ) : null}

        {/* Scrollable chat thread powered by shadcn MessageScroller */}
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
          {loadingThread ? (
            <div className="flex flex-col gap-4 p-5">
              <Skeleton className="h-14 w-3/5 self-end rounded-2xl" />
              <Skeleton className="h-24 w-3/4 rounded-2xl" />
              <Skeleton className="h-14 w-1/2 self-end rounded-2xl" />
            </div>
          ) : messages.length === 0 && !sending && !uploading ? (
            <div className="flex h-full items-center justify-center p-6">
              <Empty className="max-w-lg border">
                <EmptyHeader>
                  <EmptyTitle>Ask about Alumnx programs or match your resume</EmptyTitle>
                </EmptyHeader>
                <EmptyContent>
                  <div className="flex flex-wrap justify-center gap-2">
                    {STARTER_PROMPTS.map((prompt) => (
                      <Button
                        key={prompt}
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-10"
                        onClick={() => void handleSend(prompt)}
                      >
                        {prompt}
                      </Button>
                    ))}
                  </div>
                </EmptyContent>
              </Empty>
            </div>
          ) : (
            <MessageScrollerProvider autoScroll>
              <MessageScroller className="flex-1">
                <MessageScrollerViewport className="flex-1 px-3 py-5 sm:px-5">
                  <MessageScrollerContent className="mx-auto max-w-4xl gap-5">
                    {messages.map((msg) => {
                      const isUser = msg.role === "user";
                      const meta = msg.metadataJson;

                      return (
                        <MessageScrollerItem
                          key={msg.id}
                          messageId={msg.id}
                          scrollAnchor={isUser}
                        >
                          <Message align={isUser ? "end" : "start"} className="gap-3">
                            {!isUser ? (
                              <MessageAvatar className="mt-0.5 self-start! translate-y-0!">
                                <Avatar className="size-8">
                                  <AvatarFallback className="bg-muted text-xs font-semibold">
                                    AX
                                  </AvatarFallback>
                                </Avatar>
                              </MessageAvatar>
                            ) : null}

                            <MessageContent className="max-w-full gap-2">
                              <Bubble
                                variant={isUser ? "default" : "muted"}
                                align={isUser ? "end" : "start"}
                                className={cn(
                                  !isUser && msg.id === freshMessageId && "agent-reply-enter",
                                )}
                              >
                                <BubbleContent className="whitespace-pre-wrap">
                                  {msg.content}
                                </BubbleContent>
                              </Bubble>

                              {!isUser && meta?.abstained ? (
                                <Alert className="max-w-md py-2.5">
                                  <BookOpenTextIcon aria-hidden="true" />
                                  <AlertDescription className="text-xs">
                                    Abstained: requested details were not found in the
                                    Alumnx Knowledge Base.
                                  </AlertDescription>
                                </Alert>
                              ) : null}

                              {!isUser && meta?.jobCards && meta.jobCards.length > 0 ? (
                                <JobCardList jobs={meta.jobCards} />
                              ) : null}

                              {!isUser && meta?.citations && meta.citations.length > 0 ? (
                                <Trace className="max-w-2xl pt-0.5">
                                  <TraceCollapsible>
                                    <TraceCollapsibleTrigger>
                                      <TraceLine>
                                        <TraceIcon>
                                          <BookOpenTextIcon />
                                        </TraceIcon>
                                        <TraceTitle>
                                          {meta.citations.length}{" "}
                                          {meta.citations.length === 1
                                            ? "KB source"
                                            : "KB sources"}
                                        </TraceTitle>
                                      </TraceLine>
                                    </TraceCollapsibleTrigger>
                                    <TraceCollapsibleContent>
                                      <div className="mt-1.5 flex flex-col gap-1.5 rounded-lg border bg-card p-3 text-xs">
                                        <span className="font-medium text-foreground">
                                          Knowledge Base sections
                                        </span>
                                        <div className="flex flex-wrap gap-1.5">
                                          {meta.citations.map((c, idx) => (
                                            <Badge
                                              key={`${c.sectionTitle}-${idx}`}
                                              variant="outline"
                                              className="font-normal"
                                            >
                                              {c.sectionTitle}
                                            </Badge>
                                          ))}
                                        </div>
                                      </div>
                                    </TraceCollapsibleContent>
                                  </TraceCollapsible>
                                </Trace>
                              ) : null}

                              <MessageFooter className="flex flex-wrap items-center gap-2.5 px-0 pt-0.5">
                                <span className="text-[11px] leading-none text-muted-foreground tabular-nums">
                                  {formatTime(msg.createdAt)}
                                </span>

                                {!isUser ? (
                                  <div
                                    className="flex flex-wrap items-center gap-1.5"
                                    role="group"
                                    aria-label="Rate this response"
                                  >
                                    {(
                                      [
                                        { value: "happy", label: "Happy" },
                                        { value: "neutral", label: "Neutral" },
                                        { value: "not_happy", label: "Not happy" },
                                      ] as const
                                    ).map((opt) => {
                                      const picked = msg.feedbackLabel === opt.value;
                                      return (
                                        <Button
                                          key={opt.value}
                                          type="button"
                                          variant={picked ? "default" : "outline"}
                                          size="sm"
                                          aria-pressed={picked}
                                          onClick={() => void handleFeedback(msg.id, opt.value)}
                                          className="h-8 gap-1.5 px-2.5 text-[11px] leading-none"
                                        >
                                          <SentimentIcon label={opt.value} />
                                          <span>{opt.label}</span>
                                        </Button>
                                      );
                                    })}
                                  </div>
                                ) : null}
                              </MessageFooter>
                            </MessageContent>
                          </Message>
                        </MessageScrollerItem>
                      );
                    })}

                    {sending || uploading ? (
                      <MessageScrollerItem messageId="assistant-pending">
                        <Message align="start" className="gap-3">
                          <MessageAvatar className="mt-0.5 self-start! translate-y-0!">
                            <Avatar className="agent-avatar-active size-8">
                              <AvatarFallback className="bg-muted text-xs font-semibold">
                                AX
                              </AvatarFallback>
                            </Avatar>
                          </MessageAvatar>
                          <MessageContent className="max-w-full gap-1.5">
                            <AgentActivity
                              mode={uploading ? "resume" : pendingMode}
                              queryLabel={pendingLabel || undefined}
                            />
                          </MessageContent>
                        </Message>
                      </MessageScrollerItem>
                    ) : null}
                  </MessageScrollerContent>
                </MessageScrollerViewport>
                <MessageScrollerButton />
              </MessageScroller>
            </MessageScrollerProvider>
          )}
        </div>

        {/* Composer */}
        <Separator />
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleSend();
          }}
          className="shrink-0 bg-card px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-5"
        >
          <div className="mx-auto flex max-w-4xl flex-col gap-1.5">
            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
              className="sr-only"
              onChange={(e) => void handleResumeSelected(e)}
              aria-label="Upload PDF or Word resume"
            />
            <InputGroup className="items-center rounded-2xl border border-input! bg-background shadow-xs transition-shadow hover:border-foreground/30! focus-within:border-foreground/50! focus-within:ring-2! focus-within:ring-ring/20!">
              <label htmlFor="chat-message-input" className="sr-only">
                Type a message
              </label>
              <InputGroupTextarea
                id="chat-message-input"
                placeholder="Ask about Alumnx programs, cohorts, or attach your resume for job matches..."
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    void handleSend();
                  }
                }}
                rows={1}
                disabled={sending}
                className="max-h-36 min-h-11 py-2.5 pl-4 text-sm leading-snug placeholder:text-muted-foreground/85"
              />
              <InputGroupAddon align="inline-end" className="gap-2 pr-2">
                <InputGroupButton
                  type="button"
                  variant="outline"
                  size="icon-sm"
                  className="size-9 rounded-xl border-border bg-background text-foreground hover:bg-muted"
                  disabled={uploading}
                  onClick={() => fileInputRef.current?.click()}
                  title="Attach PDF or DOCX resume"
                  aria-label="Attach PDF or DOCX resume"
                >
                  {uploading ? (
                    <Loader2Icon className="animate-spin" aria-hidden="true" />
                  ) : (
                    <PaperclipIcon aria-hidden="true" />
                  )}
                </InputGroupButton>
                <InputGroupButton
                  type="submit"
                  variant="default"
                  size="sm"
                  className="h-9 gap-1.5 rounded-xl px-4 font-medium shadow-xs transition-opacity disabled:opacity-45"
                  disabled={!draft.trim() || sending}
                >
                  {sending ? (
                    <Loader2Icon className="animate-spin" aria-hidden="true" />
                  ) : (
                    <SendIcon data-icon="inline-start" aria-hidden="true" />
                  )}
                  Send
                </InputGroupButton>
              </InputGroupAddon>
            </InputGroup>
          </div>
        </form>
    </div>
  );
}
