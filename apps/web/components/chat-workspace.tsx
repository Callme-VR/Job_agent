"use client";

import * as React from "react";
import {
  AlertCircleIcon,
  ArrowUpRightIcon,
  BookOpenTextIcon,
  BriefcaseBusinessIcon,
  DownloadIcon,
  FileTextIcon,
  FrownIcon,
  MehIcon,
  MessageSquarePlusIcon,
  PanelLeftIcon,
  PaperclipIcon,
  SendIcon,
  SmileIcon,
  Trash2Icon,
  UserCheckIcon,
  BotIcon,
  Loader2Icon,
} from "lucide-react";
import {
  createConversation,
  deleteConversation,
  deleteResume,
  getConversationDetail,
  getResumeDownloadUrl,
  listConversations,
  sendChatMessage,
  submitFeedback,
  uploadResume,
  type ChatMessageRecord,
  type ConversationRecord,
  type JobCardItem,
  type SentimentLabel,
  type UploadedResumeRecord,
} from "@/lib/api";
import {
  formatBytes,
  formatShortDate,
  formatTime,
  formatTokens,
  formatUsd,
  sentimentDisplay,
  sourceDisplay,
  stageLabel,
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
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupTextarea,
} from "@/components/ui/input-group";
import { Marker, MarkerContent } from "@/components/ui/marker";
import {
  Message,
  MessageAvatar,
  MessageContent,
  MessageFooter,
  MessageHeader,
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
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "@/components/ui/toast";
import {
  Trace,
  TraceCollapsible,
  TraceCollapsibleContent,
  TraceCollapsibleTrigger,
  TraceDescription,
  TraceIcon,
  TraceLine,
  TraceTitle,
} from "@/components/ui/trace";

const MAX_RESUME_BYTES = 4 * 1024 * 1024;

const STARTER_PROMPTS = [
  "What programs does Alumnx AI Labs offer?",
  "When does the next cohort start?",
  "Suggest relevant AI Engineer jobs for my resume.",
];

function SentimentIcon({ label }: { label: SentimentLabel | null | undefined }) {
  if (label === "happy") return <SmileIcon className="size-3.5" aria-hidden="true" />;
  if (label === "neutral") return <MehIcon className="size-3.5" aria-hidden="true" />;
  if (label === "not_happy") return <FrownIcon className="size-3.5" aria-hidden="true" />;
  return null;
}

function JobCardList({ jobs }: { jobs: JobCardItem[] }) {
  if (jobs.length === 0) return null;
  return (
    <div className="flex w-full max-w-xl flex-col gap-2.5 pt-1">
      {jobs.map((job) => (
        <Card key={`${job.jobUrl}-${job.title}`} size="sm" className="gap-2 py-3">
          <CardHeader className="px-3.5 pb-0">
            <div className="flex items-start justify-between gap-2">
              <div className="flex min-w-0 flex-col gap-0.5">
                <CardTitle className="text-sm leading-snug">{job.title}</CardTitle>
                <CardDescription className="text-xs">
                  {[job.company, job.location, job.workMode, job.experience]
                    .filter((part): part is string => Boolean(part && part.trim()))
                    .join(" · ")}
                </CardDescription>
              </div>
              <Badge variant="secondary" className="shrink-0 tabular-nums">
                {Math.round(job.matchScore)}% match
              </Badge>
            </div>
          </CardHeader>
          <CardContent className="flex flex-col gap-2 px-3.5 pt-0">
            <p className="text-xs leading-relaxed text-muted-foreground">
              {job.fitReason}
            </p>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap gap-1.5">
                {job.highlightSkills.slice(0, 4).map((skill) => (
                  <Badge key={skill} variant="outline" className="text-[11px] font-normal">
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
                className="h-9 shrink-0"
              >
                View job
                <ArrowUpRightIcon data-icon="inline-end" aria-hidden="true" />
              </Button>
            </div>
            <span className="text-[11px] text-muted-foreground">
              Source: {job.sourceTool === "search_jobs_by_resume" ? "Resume search (MCP)" : "Keyword search (MCP)"}
            </span>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

export function ChatWorkspace() {
  const [conversations, setConversations] = React.useState<ConversationRecord[]>([]);
  const [activeId, setActiveId] = React.useState<string | null>(null);
  const [activeConv, setActiveConv] = React.useState<ConversationRecord | null>(null);
  const [messages, setMessages] = React.useState<ChatMessageRecord[]>([]);
  const [activeResume, setActiveResume] = React.useState<UploadedResumeRecord | null>(null);

  const [loadingList, setLoadingList] = React.useState(true);
  const [loadingThread, setLoadingThread] = React.useState(false);
  const [listError, setListError] = React.useState<string | null>(null);
  const [chatError, setChatError] = React.useState<string | null>(null);

  const [draft, setDraft] = React.useState("");
  const [sending, setSending] = React.useState(false);
  const [uploading, setUploading] = React.useState(false);
  const [pendingMode, setPendingMode] = React.useState<AgentActivityMode>("kb");
  const [pendingLabel, setPendingLabel] = React.useState<string>("");
  const [freshMessageId, setFreshMessageId] = React.useState<string | null>(null);
  const [mobileListOpen, setMobileListOpen] = React.useState(false);

  const fileInputRef = React.useRef<HTMLInputElement | null>(null);

  const refreshConversations = React.useCallback(async () => {
    setListError(null);
    try {
      const data = await listConversations();
      setConversations(data.conversations);
      return data.conversations;
    } catch (err) {
      setListError(err instanceof Error ? err.message : "Could not load conversations.");
      return [];
    } finally {
      setLoadingList(false);
    }
  }, []);

  const loadThread = React.useCallback(
    async (id: string, options?: { silent?: boolean }) => {
      const silent = Boolean(options?.silent);
      if (!silent) {
        setLoadingThread(true);
        setActiveResume(null);
        setFreshMessageId(null);
      }
      setChatError(null);
      setActiveId(id);
      try {
        const data = await getConversationDetail(id);
        setActiveConv(data.conversation);
        setMessages(data.messages);
      } catch (err) {
        setChatError(err instanceof Error ? err.message : "Could not open this conversation.");
      } finally {
        if (!silent) setLoadingThread(false);
      }
    },
    [],
  );

  React.useEffect(() => {
    let mounted = true;
    void (async () => {
      const rows = await refreshConversations();
      if (!mounted) return;
      if (rows.length > 0 && rows[0]) {
        await loadThread(rows[0].id);
      }
    })();
    return () => {
      mounted = false;
    };
  }, [refreshConversations, loadThread]);

  async function handleNewChat() {
    setChatError(null);
    try {
      const { conversation } = await createConversation();
      setConversations((prev) => [conversation, ...prev]);
      setActiveId(conversation.id);
      setActiveConv(conversation);
      setMessages([]);
      setActiveResume(null);
      setMobileListOpen(false);
    } catch (err) {
      toast.add({
        type: "error",
        title: "Could not start chat",
        description: err instanceof Error ? err.message : "Try again in a moment.",
      });
    }
  }

  async function handleDeleteConversation(id: string) {
    try {
      await deleteConversation(id);
      const remaining = conversations.filter((c) => c.id !== id);
      setConversations(remaining);
      if (activeId === id) {
        if (remaining[0]) {
          await loadThread(remaining[0].id);
        } else {
          setActiveId(null);
          setActiveConv(null);
          setMessages([]);
          setActiveResume(null);
        }
      }
      toast.add({ type: "success", title: "Conversation deleted" });
    } catch (err) {
      toast.add({
        type: "error",
        title: "Delete failed",
        description: err instanceof Error ? err.message : "Try again.",
      });
    }
  }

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
      setConversations((prev) =>
        prev.map((c) =>
          c.id === activeId
            ? {
                ...c,
                sentimentLabel: res.sentimentLabel,
                sentimentSource: res.sentimentSource,
              }
            : c,
        ),
      );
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

  // Group messages by day string for date Marker dividers
  const groupedItems = React.useMemo(() => {
    const out: Array<
      | { kind: "marker"; key: string; label: string }
      | { kind: "message"; key: string; message: ChatMessageRecord }
    > = [];
    let lastDate = "";
    for (const msg of messages) {
      const dateLabel = formatShortDate(msg.createdAt) || "Today";
      if (dateLabel !== lastDate) {
        out.push({ kind: "marker", key: `date-${msg.id}`, label: dateLabel });
        lastDate = dateLabel;
      }
      out.push({ kind: "message", key: msg.id, message: msg });
    }
    return out;
  }, [messages]);

  const sessionSidebarContent = (
    <div className="flex h-full min-h-0 flex-col bg-sidebar text-sidebar-foreground">
      <div className="flex items-center justify-between gap-2 border-b p-3">
        <span className="font-heading text-sm font-semibold">Conversations</span>
        <Button
          type="button"
          size="sm"
          onClick={() => void handleNewChat()}
          className="h-9 gap-1.5"
        >
          <MessageSquarePlusIcon data-icon="inline-start" aria-hidden="true" />
          New chat
        </Button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-2">
        {loadingList ? (
          <div className="flex flex-col gap-2 p-1">
            <Skeleton className="h-16 w-full rounded-lg" />
            <Skeleton className="h-16 w-full rounded-lg" />
            <Skeleton className="h-16 w-full rounded-lg" />
          </div>
        ) : listError ? (
          <Alert variant="destructive" className="m-1">
            <AlertCircleIcon aria-hidden="true" />
            <AlertTitle>Failed to load chats</AlertTitle>
            <AlertDescription>{listError}</AlertDescription>
          </Alert>
        ) : conversations.length === 0 ? (
          <div className="flex flex-col items-center gap-2 px-3 py-8 text-center">
            <p className="text-sm font-medium">No conversations yet</p>
            <p className="text-xs text-muted-foreground">
              Send a message or upload a PDF/DOCX resume to start. History persists
              across sessions in PostgreSQL.
            </p>
          </div>
        ) : (
          <ul className="flex flex-col gap-1" role="list">
            {conversations.map((conv) => {
              const selected = conv.id === activeId;
              const convTokens = conv.totalInputTokens + conv.totalOutputTokens;
              return (
                <li key={conv.id} className="group/item relative flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      void loadThread(conv.id);
                      setMobileListOpen(false);
                    }}
                    className={cn(
                      "flex min-w-0 flex-1 flex-col gap-1 rounded-lg px-3 py-2.5 text-left transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      selected
                        ? "bg-sidebar-accent text-sidebar-accent-foreground"
                        : "hover:bg-sidebar-accent/60",
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-sm font-medium">{conv.title}</span>
                      <span className="shrink-0 text-[11px] text-muted-foreground tabular-nums">
                        {formatShortDate(conv.updatedAt)}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
                      <span className="truncate">{conv.questionCategory}</span>
                      {convTokens > 0 ? (
                        <span className="tabular-nums">
                          · {formatTokens(convTokens)} tok
                        </span>
                      ) : null}
                      {conv.sentimentLabel ? (
                        <span className="inline-flex items-center gap-1 text-foreground/80">
                          · <SentimentIcon label={conv.sentimentLabel} />
                          {sentimentDisplay(conv.sentimentLabel)}
                        </span>
                      ) : null}
                    </div>
                  </button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    onClick={() => void handleDeleteConversation(conv.id)}
                    aria-label={`Delete conversation ${conv.title}`}
                    className="size-9 shrink-0 text-muted-foreground hover:text-destructive"
                  >
                    <Trash2Icon aria-hidden="true" />
                  </Button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );

  const convTotalTokens = activeConv
    ? activeConv.totalInputTokens + activeConv.totalOutputTokens
    : 0;

  return (
    <main className="flex h-[calc(100dvh-3.5rem)] max-h-[calc(100dvh-3.5rem)] min-h-0 w-full overflow-hidden">
      {/* Desktop persistent session sidebar */}
      <aside
        aria-label="Conversation history"
        className="hidden h-full min-h-0 w-80 shrink-0 overflow-hidden border-r lg:block"
      >
        {sessionSidebarContent}
      </aside>

      {/* Active chat column */}
      <section className="flex h-full min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-background">
        {/* Chat top bar */}
        <div className="flex shrink-0 items-center justify-between gap-2 border-b bg-card px-3 py-2.5 sm:px-4">
          <div className="flex min-w-0 items-center gap-2.5">
            <Sheet open={mobileListOpen} onOpenChange={setMobileListOpen}>
              <SheetTrigger
                render={
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-10 gap-1.5 px-2.5 lg:hidden"
                    aria-label="Open conversation list"
                  />
                }
              >
                <PanelLeftIcon data-icon="inline-start" aria-hidden="true" />
                Chats
              </SheetTrigger>
              <SheetContent side="left" className="w-80 max-w-[90vw] p-0">
                <SheetHeader className="sr-only">
                  <SheetTitle>Conversation history</SheetTitle>
                </SheetHeader>
                {sessionSidebarContent}
              </SheetContent>
            </Sheet>

            <Avatar className="size-9 shrink-0">
              <AvatarFallback className="bg-primary text-xs font-semibold text-primary-foreground">
                AI
              </AvatarFallback>
            </Avatar>
            <div className="flex min-w-0 flex-col">
              <h1 className="truncate font-heading text-sm font-semibold">
                {activeConv ? activeConv.title : "Alumnx AI Labs Assistant"}
              </h1>
              <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                <span>
                  {activeConv ? activeConv.questionCategory : "Programs, cohorts & live job matching"}
                </span>
                {activeConv?.sentimentSource ? (
                  <span className="inline-flex items-center gap-1">
                    ·
                    {activeConv.sentimentSource === "human_provided" ? (
                      <UserCheckIcon className="size-3" aria-hidden="true" />
                    ) : (
                      <BotIcon className="size-3" aria-hidden="true" />
                    )}
                    {sourceDisplay(activeConv.sentimentSource)}
                  </span>
                ) : null}
              </div>
            </div>
          </div>

          {activeConv ? (
            <div className="hidden shrink-0 items-center gap-2 sm:flex">
              <Badge variant="outline" className="tabular-nums">
                {formatTokens(convTotalTokens)} tokens
              </Badge>
              <Badge variant="secondary" className="tabular-nums">
                {formatUsd(activeConv.totalCostUsd)}
              </Badge>
            </div>
          ) : null}
        </div>

        {/* Active resume strip (if uploaded in this session) */}
        {activeResume ? (
          <div className="shrink-0 border-b bg-muted/40 px-3 py-2 sm:px-4">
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
              <AttachmentActions>
                <AttachmentAction
                  aria-label="Download uploaded resume"
                  onClick={() => void handleDownloadResume(activeResume.id)}
                >
                  <DownloadIcon aria-hidden="true" />
                </AttachmentAction>
                <AttachmentAction
                  aria-label="Delete uploaded resume"
                  onClick={() => void handleRemoveResume(activeResume.id)}
                >
                  <Trash2Icon aria-hidden="true" />
                </AttachmentAction>
              </AttachmentActions>
            </Attachment>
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
                  <EmptyMedia variant="icon">
                    <BriefcaseBusinessIcon aria-hidden="true" />
                  </EmptyMedia>
                  <EmptyTitle>Ask about Alumnx programs or match your resume</EmptyTitle>
                  <EmptyDescription>
                    Answers come from the Alumnx Knowledge Base. Upload a PDF or
                    DOCX resume (max 4 MB) to search live jobs via MCP and see
                    ranked matches with fit notes and costs.
                  </EmptyDescription>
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
                    {groupedItems.map((item) => {
                      if (item.kind === "marker") {
                        return (
                          <MessageScrollerItem key={item.key} messageId={item.key}>
                            <Marker variant="separator">
                              <MarkerContent>{item.label}</MarkerContent>
                            </Marker>
                          </MessageScrollerItem>
                        );
                      }

                      const msg = item.message;
                      const isUser = msg.role === "user";
                      const meta = msg.metadataJson;

                      return (
                        <MessageScrollerItem
                          key={item.key}
                          messageId={msg.id}
                          scrollAnchor={isUser}
                        >
                          <Message align={isUser ? "end" : "start"}>
                            {!isUser ? (
                              <MessageAvatar>
                                <Avatar className="size-8">
                                  <AvatarFallback className="bg-muted text-xs font-semibold">
                                    AX
                                  </AvatarFallback>
                                </Avatar>
                              </MessageAvatar>
                            ) : null}

                            <MessageContent className="max-w-full gap-1.5">
                              {!isUser ? (
                                <MessageHeader>Alumnx AI Labs Assistant</MessageHeader>
                              ) : null}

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

                              {!isUser &&
                              ((meta?.citations && meta.citations.length > 0) ||
                                (meta?.usage && meta.usage.stages.length > 0)) ? (
                                <Trace className="max-w-xl pt-0.5">
                                  <TraceCollapsible>
                                    <TraceCollapsibleTrigger>
                                      <TraceLine>
                                        <TraceIcon>
                                          <BookOpenTextIcon />
                                        </TraceIcon>
                                        <TraceTitle>
                                          {meta.usage
                                            ? `${formatTokens(meta.usage.inputTokens)} in / ${formatTokens(meta.usage.outputTokens)} out · ${formatUsd(meta.usage.estimatedCostUsd)}`
                                            : `${meta.citations?.length ?? 0} KB citations`}
                                        </TraceTitle>
                                        {meta.usage?.stages.length ? (
                                          <TraceDescription>
                                            {meta.usage.stages.length} stages
                                          </TraceDescription>
                                        ) : null}
                                      </TraceLine>
                                    </TraceCollapsibleTrigger>
                                    <TraceCollapsibleContent>
                                      <div className="mt-1.5 flex flex-col gap-2 rounded-lg border bg-card p-3 text-xs">
                                        {meta.citations && meta.citations.length > 0 ? (
                                          <div className="flex flex-col gap-1">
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
                                        ) : null}

                                        {meta.usage && meta.usage.stages.length > 0 ? (
                                          <div className="flex flex-col gap-1">
                                            <span className="font-medium text-foreground">
                                              Stage-wise tokens and cost
                                            </span>
                                            <div className="flex flex-col gap-1">
                                              {meta.usage.stages.map((st, idx) => (
                                                <div
                                                  key={`${st.stage}-${idx}`}
                                                  className="flex items-center justify-between gap-3 text-muted-foreground tabular-nums"
                                                >
                                                  <span className="truncate">
                                                    {stageLabel(st.stage)} ({st.model})
                                                  </span>
                                                  <span className="shrink-0">
                                                    {st.inputTokens}/{st.outputTokens} ·{" "}
                                                    {formatUsd(st.estimatedCostUsd)} ·{" "}
                                                    {st.latencyMs}ms
                                                  </span>
                                                </div>
                                              ))}
                                            </div>
                                          </div>
                                        ) : null}
                                      </div>
                                    </TraceCollapsibleContent>
                                  </TraceCollapsible>
                                </Trace>
                              ) : null}

                              <MessageFooter className="flex flex-wrap items-center gap-2">
                                <span className="text-[11px] text-muted-foreground tabular-nums">
                                  {formatTime(msg.createdAt)}
                                </span>

                                {!isUser ? (
                                  <div
                                    className="flex flex-wrap items-center gap-1"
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
                                          className="h-8 gap-1 px-2.5 text-[11px]"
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
                        <Message align="start">
                          <MessageAvatar>
                            <Avatar className="agent-avatar-active size-8">
                              <AvatarFallback className="bg-muted text-xs font-semibold">
                                AX
                              </AvatarFallback>
                            </Avatar>
                          </MessageAvatar>
                          <MessageContent className="max-w-full gap-1.5">
                            <MessageHeader>Alumnx AI Labs Assistant</MessageHeader>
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
          className="shrink-0 bg-card p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-5"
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
            <InputGroup className="rounded-xl bg-background">
              <label htmlFor="chat-message-input" className="sr-only">
                Type a message
              </label>
              <InputGroupTextarea
                id="chat-message-input"
                placeholder="Ask about Alumnx programs, cohorts, or upload your resume for job matches..."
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
                className="max-h-36 min-h-11 py-2.5 text-sm"
              />
              <InputGroupAddon align="inline-end" className="gap-1 pr-1.5">
                <InputGroupButton
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  className="size-9"
                  disabled={uploading}
                  onClick={() => fileInputRef.current?.click()}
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
                  className="h-9 gap-1.5 px-3"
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
            <p className="text-[11px] text-muted-foreground">
              PDF or DOCX up to 4 MB. Stored in a private Neon Object Storage bucket.
              Use your own or a made-up resume only.
            </p>
          </div>
        </form>
      </section>
    </main>
  );
}
