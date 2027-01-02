"use client";

import * as React from "react";
import Link from "next/link";
import {
  AlertCircleIcon,
  BotIcon,
  FrownIcon,
  MehIcon,
  RefreshCwIcon,
  SmileIcon,
  UserCheckIcon,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  Pie,
  PieChart,
  XAxis,
  YAxis,
} from "recharts";
import {
  fetchAnalytics,
  getConversationDetail,
  type AnalyticsResponse,
  type ChatMessageRecord,
  type ConversationRecord,
  type FeedbackSource,
  type SentimentLabel,
  type UsageEventRecord,
} from "@/lib/api";
import {
  formatDateTime,
  formatTokens,
  formatUsd,
  sentimentDisplay,
  sourceDisplay,
  stageLabel,
} from "@/lib/format";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/components/ui/empty";
import { Separator } from "@/components/ui/separator";
import { SidebarTrigger } from "@/components/ui/sidebar";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

type DateRangeKey = "all" | "7d" | "30d";

const categoryChartConfig = {
  count: { label: "Conversations", color: "var(--chart-2)" },
} satisfies ChartConfig;

const trendChartConfig = {
  tokens: { label: "Tokens", color: "var(--chart-2)" },
  costUsd: { label: "Estimated Cost (USD)", color: "var(--chart-5)" },
} satisfies ChartConfig;

const stageChartConfig = {
  totalTokens: { label: "Tokens", color: "var(--chart-3)" },
} satisfies ChartConfig;

const sentimentChartConfig = {
  happy: { label: "Happy", color: "var(--chart-2)" },
  neutral: { label: "Neutral", color: "var(--chart-4)" },
  not_happy: { label: "Not happy", color: "var(--destructive)" },
} satisfies ChartConfig;

function SentimentBadge({ label }: { label: SentimentLabel | null }) {
  if (!label) {
    return (
      <Badge variant="outline" className="font-normal text-muted-foreground">
        Pending
      </Badge>
    );
  }
  const Icon =
    label === "happy" ? SmileIcon : label === "neutral" ? MehIcon : FrownIcon;
  return (
    <Badge
      variant={label === "not_happy" ? "destructive" : label === "happy" ? "secondary" : "outline"}
      className="gap-1 font-normal"
    >
      <Icon className="size-3" aria-hidden="true" />
      {sentimentDisplay(label)}
    </Badge>
  );
}

function SourceBadge({ source }: { source: FeedbackSource | null }) {
  if (!source) {
    return <span className="text-xs text-muted-foreground">Not rated</span>;
  }
  const isHuman = source === "human_provided";
  return (
    <Badge variant={isHuman ? "default" : "outline"} className="gap-1 font-normal">
      {isHuman ? (
        <UserCheckIcon className="size-3" aria-hidden="true" />
      ) : (
        <BotIcon className="size-3" aria-hidden="true" />
      )}
      {sourceDisplay(source)}
    </Badge>
  );
}

export function AnalyticsDashboard() {
  const [range, setRange] = React.useState<DateRangeKey>("all");
  const [data, setData] = React.useState<AnalyticsResponse | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  const [selectedConvId, setSelectedConvId] = React.useState<string | null>(null);
  const [drilldown, setDrilldown] = React.useState<{
    conversation: ConversationRecord;
    messages: ChatMessageRecord[];
    usageEvents: UsageEventRecord[];
  } | null>(null);
  const [drillLoading, setDrillLoading] = React.useState(false);
  const [drillError, setDrillError] = React.useState<string | null>(null);

  const loadAnalytics = React.useCallback(async (selectedRange: DateRangeKey) => {
    setLoading(true);
    setError(null);
    try {
      const now = new Date();
      let from: string | undefined;
      if (selectedRange === "7d") {
        from = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000).toISOString();
      } else if (selectedRange === "30d") {
        from = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000).toISOString();
      }
      const res = await fetchAnalytics({ from, limit: 25 });
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load analytics.");
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void loadAnalytics(range);
  }, [range, loadAnalytics]);

  async function openDrilldown(id: string) {
    setSelectedConvId(id);
    setDrilldown(null);
    setDrillError(null);
    setDrillLoading(true);
    try {
      const detail = await getConversationDetail(id);
      setDrilldown(detail);
    } catch (err) {
      setDrillError(
        err instanceof Error
          ? err.message
          : "This conversation belongs to another browser session and cannot be inspected here.",
      );
    } finally {
      setDrillLoading(false);
    }
  }

  const stageChartData = (data?.stageUsage ?? []).map((row) => ({
    stage: stageLabel(row.stage),
    totalTokens: row.inputTokens + row.outputTokens,
    costUsd: row.costUsd,
  }));

  const sentimentNonZero = (data?.sentimentDistribution ?? []).filter((s) => s.count > 0);
  const humanSource = data?.feedbackSources.find((s) => s.source === "human_provided");
  const aiSource = data?.feedbackSources.find((s) => s.source === "ai_evaluated");

  return (
    <div className="flex min-w-0 flex-1 flex-col bg-background">
      {/* Slim sticky header matching the chat workspace shell */}
      <header className="sticky top-0 z-20 flex min-h-14 shrink-0 flex-wrap items-center justify-between gap-2 border-b bg-card/85 px-4 py-2 backdrop-blur-sm sm:px-5">
        <div className="flex min-w-0 items-center gap-2.5">
          <SidebarTrigger
            className="size-10 shrink-0 md:size-8"
            aria-label="Toggle navigation sidebar"
          />
          <Separator orientation="vertical" className="hidden h-5 self-center! sm:block" />
          <div className="flex min-w-0 flex-col">
            <h1 className="truncate font-heading text-sm font-semibold sm:text-base">
              Agent analytics
            </h1>
            <p className="hidden truncate text-xs text-muted-foreground sm:block">
              Conversation metrics, token costs, and Human Provided vs AI Evaluated feedback.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            className="flex items-center gap-0.5 rounded-lg border bg-background p-0.5"
            role="group"
            aria-label="Date range"
          >
            {(
              [
                { key: "all", label: "All time" },
                { key: "30d", label: "30d" },
                { key: "7d", label: "7d" },
              ] as const
            ).map((opt) => (
              <Button
                key={opt.key}
                type="button"
                size="sm"
                variant={range === opt.key ? "default" : "ghost"}
                onClick={() => setRange(opt.key)}
                aria-pressed={range === opt.key}
                className="h-9 px-2.5 text-xs md:h-8"
              >
                {opt.label}
              </Button>
            ))}
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void loadAnalytics(range)}
            disabled={loading}
            className="h-10 gap-1.5 px-3 md:h-9"
          >
            <RefreshCwIcon
              data-icon="inline-start"
              className={loading ? "animate-spin" : undefined}
              aria-hidden="true"
            />
            <span className="hidden sm:inline">Refresh</span>
          </Button>
        </div>
      </header>

      <div className="mx-auto flex w-full max-w-7xl min-w-0 flex-1 flex-col gap-5 p-3 sm:gap-6 sm:p-5 lg:p-6">

      {error ? (
        <Alert variant="destructive">
          <AlertCircleIcon aria-hidden="true" />
          <AlertTitle>Analytics unavailable</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}

      {/* KPI row (live DB numbers only, zero fake deltas) */}
      <section aria-label="Key metrics" className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 xl:grid-cols-4">
        {loading && !data ? (
          Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-24 w-full rounded-xl" />
          ))
        ) : (
          <>
            <Card>
              <CardHeader className="pb-1">
                <CardDescription>Total conversations</CardDescription>
                <CardTitle className="text-2xl tabular-nums">
                  {(data?.kpis.totalConversations ?? 0).toLocaleString()}
                </CardTitle>
              </CardHeader>
            </Card>
            <Card>
              <CardHeader className="pb-1">
                <CardDescription>Total user queries</CardDescription>
                <CardTitle className="text-2xl tabular-nums">
                  {(data?.kpis.totalQueries ?? 0).toLocaleString()}
                </CardTitle>
              </CardHeader>
            </Card>
            <Card>
              <CardHeader className="pb-1">
                <CardDescription>Total tokens tracked</CardDescription>
                <CardTitle className="text-2xl tabular-nums">
                  {formatTokens(data?.kpis.totalTokens ?? 0)}
                </CardTitle>
              </CardHeader>
            </Card>
            <Card>
              <CardHeader className="pb-1">
                <CardDescription>Estimated cost (USD)</CardDescription>
                <CardTitle className="text-2xl tabular-nums">
                  {formatUsd(data?.kpis.estimatedCostUsd ?? 0)}
                </CardTitle>
              </CardHeader>
            </Card>
          </>
        )}
      </section>

      {/* Empty first-run state when Postgres has 0 conversations */}
      {!loading && data && data.kpis.totalConversations === 0 ? (
        <Empty className="border bg-card py-12">
          <EmptyHeader>
            <EmptyTitle>No conversations recorded yet</EmptyTitle>
            <EmptyDescription>
              Start a conversation or upload a resume in the chat interface to populate
              live question categories, sentiment sources, token usage, and cost trends
              from PostgreSQL.
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button render={<Link href="/" />} nativeButton={false}>
              Open chat workspace
            </Button>
          </EmptyContent>
        </Empty>
      ) : null}

      {/* Core Scope 3 charts */}
      {data && data.kpis.totalConversations > 0 ? (
        <>
          <section className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {/* Question Types */}
            <Card className="min-w-0">
              <CardHeader>
                <CardTitle className="text-base">Question types asked</CardTitle>
                <CardDescription>
                  Share of conversations classified into each topic.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <ChartContainer config={categoryChartConfig} className="h-56 w-full">
                  <BarChart
                    data={data.questionTypes}
                    layout="vertical"
                    margin={{ left: 8, right: 16, top: 4, bottom: 4 }}
                  >
                    <CartesianGrid horizontal={false} />
                    <XAxis type="number" allowDecimals={false} hide />
                    <YAxis
                      type="category"
                      dataKey="category"
                      width={126}
                      tickLine={false}
                      axisLine={false}
                      tick={{ fontSize: 11 }}
                    />
                    <ChartTooltip content={<ChartTooltipContent />} />
                    <Bar dataKey="count" fill="var(--color-count)" radius={[0, 4, 4, 0]} />
                  </BarChart>
                </ChartContainer>
              </CardContent>
            </Card>

            {/* Sentiment Distribution */}
            <Card className="min-w-0">
              <CardHeader>
                <CardTitle className="text-base">Sentiment distribution</CardTitle>
                <CardDescription>
                  Happy, Neutral, and Not happy across evaluated chats.
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col gap-3">
                {sentimentNonZero.length === 0 ? (
                  <p className="py-12 text-center text-sm text-muted-foreground">
                    No feedback or AI sentiment recorded yet.
                  </p>
                ) : (
                  <ChartContainer config={sentimentChartConfig} className="mx-auto h-44 w-full">
                    <PieChart>
                      <ChartTooltip content={<ChartTooltipContent nameKey="label" />} />
                      <Pie
                        data={sentimentNonZero}
                        dataKey="count"
                        nameKey="label"
                        innerRadius={44}
                        outerRadius={72}
                        paddingAngle={2}
                      >
                        {sentimentNonZero.map((entry) => (
                          <Cell
                            key={entry.label}
                            fill={`var(--color-${entry.label})`}
                          />
                        ))}
                      </Pie>
                    </PieChart>
                  </ChartContainer>
                )}
                <div className="flex flex-wrap justify-between gap-2 text-xs">
                  {data.sentimentDistribution.map((s) => (
                    <div key={s.label} className="flex items-center gap-1.5 tabular-nums">
                      <span className="text-muted-foreground">
                        {sentimentDisplay(s.label)}:
                      </span>
                      <span className="font-medium">
                        {s.count} ({s.percentage}%)
                      </span>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>

            {/* Feedback Source: Human Provided vs AI Evaluated */}
            <Card className="min-w-0 md:col-span-2 xl:col-span-1">
              <CardHeader>
                <CardTitle className="text-base">Feedback source split</CardTitle>
                <CardDescription>
                  Human votes always take priority and are never overwritten by AI.
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col gap-4">
                <div className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between text-sm">
                    <span className="inline-flex items-center gap-1.5 font-medium">
                      <UserCheckIcon className="size-4" aria-hidden="true" />
                      Human Provided
                    </span>
                    <span className="tabular-nums text-muted-foreground">
                      {humanSource?.count ?? 0} ({humanSource?.percentage ?? 0}%)
                    </span>
                  </div>
                  <div className="h-3 w-full overflow-hidden rounded-full bg-muted">
                    <div
                      className="h-full rounded-full bg-primary"
                      style={{ width: `${humanSource?.percentage ?? 0}%` }}
                    />
                  </div>
                  <span className="text-xs text-muted-foreground">
                    Explicitly submitted using the Happy / Neutral / Not happy buttons.
                  </span>
                </div>

                <Separator />

                <div className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between text-sm">
                    <span className="inline-flex items-center gap-1.5 font-medium">
                      <BotIcon className="size-4" aria-hidden="true" />
                      AI Evaluated
                    </span>
                    <span className="tabular-nums text-muted-foreground">
                      {aiSource?.count ?? 0} ({aiSource?.percentage ?? 0}%)
                    </span>
                  </div>
                  <div className="h-3 w-full overflow-hidden rounded-full bg-muted">
                    <div
                      className="h-full rounded-full bg-[var(--chart-2)]"
                      style={{ width: `${aiSource?.percentage ?? 0}%` }}
                    />
                  </div>
                  <span className="text-xs text-muted-foreground">
                    Inferred from conversation context when the user gave no vote.
                  </span>
                </div>
              </CardContent>
            </Card>
          </section>

          {/* Cost trend + stage breakdown */}
          <section className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            <Card className="min-w-0">
              <CardHeader>
                <CardTitle className="text-base">Daily token and cost trend</CardTitle>
                <CardDescription>
                  Total tokens consumed and estimated USD cost per day.
                </CardDescription>
              </CardHeader>
              <CardContent>
                {data.costTrend.length === 0 ? (
                  <p className="py-12 text-center text-sm text-muted-foreground">
                    No LLM usage events logged yet.
                  </p>
                ) : (
                  <ChartContainer config={trendChartConfig} className="h-64 w-full">
                    <ComposedChart
                      data={data.costTrend}
                      margin={{ left: 4, right: 12, top: 8, bottom: 4 }}
                    >
                      <CartesianGrid vertical={false} />
                      <XAxis dataKey="date" tickLine={false} axisLine={false} />
                      <YAxis
                        yAxisId="tokens"
                        tickLine={false}
                        axisLine={false}
                        tickFormatter={(v) => formatTokens(Number(v))}
                      />
                      <YAxis
                        yAxisId="cost"
                        orientation="right"
                        tickLine={false}
                        axisLine={false}
                        tickFormatter={(v) => `$${Number(v).toFixed(3)}`}
                      />
                      <ChartTooltip content={<ChartTooltipContent />} />
                      <Bar
                        yAxisId="tokens"
                        dataKey="tokens"
                        fill="var(--color-tokens)"
                        radius={[4, 4, 0, 0]}
                      />
                      <Line
                        yAxisId="cost"
                        type="monotone"
                        dataKey="costUsd"
                        stroke="var(--color-costUsd)"
                        strokeWidth={2}
                        dot={{ r: 3 }}
                      />
                    </ComposedChart>
                  </ChartContainer>
                )}
              </CardContent>
            </Card>

            <Card className="min-w-0">
              <CardHeader>
                <CardTitle className="text-base">Stage-wise token usage</CardTitle>
                <CardDescription>
                  Tokens grouped by pipeline stage logged via callGeminiLogged().
                </CardDescription>
              </CardHeader>
              <CardContent>
                {stageChartData.length === 0 ? (
                  <p className="py-12 text-center text-sm text-muted-foreground">
                    No stage telemetry logged yet.
                  </p>
                ) : (
                  <ChartContainer config={stageChartConfig} className="h-64 w-full">
                    <BarChart
                      data={stageChartData}
                      layout="vertical"
                      margin={{ left: 8, right: 16, top: 8, bottom: 4 }}
                    >
                      <CartesianGrid horizontal={false} />
                      <XAxis
                        type="number"
                        tickLine={false}
                        axisLine={false}
                        tickFormatter={(v) => formatTokens(Number(v))}
                      />
                      <YAxis
                        type="category"
                        dataKey="stage"
                        width={118}
                        tickLine={false}
                        axisLine={false}
                        tick={{ fontSize: 11 }}
                      />
                      <ChartTooltip content={<ChartTooltipContent />} />
                      <Bar
                        dataKey="totalTokens"
                        fill="var(--color-totalTokens)"
                        radius={[0, 4, 4, 0]}
                      />
                    </BarChart>
                  </ChartContainer>
                )}
              </CardContent>
            </Card>
          </section>

          {/* Conversation-level analytics table */}
          <Card className="min-w-0">
            <CardHeader>
              <CardTitle className="text-base">Recent conversations</CardTitle>
              <CardDescription>
                Select any row to inspect message history and stage-level token events.
              </CardDescription>
            </CardHeader>
            <CardContent className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Conversation</TableHead>
                    <TableHead>Category</TableHead>
                    <TableHead>Sentiment</TableHead>
                    <TableHead>Feedback source</TableHead>
                    <TableHead className="text-right">Tokens (in / out)</TableHead>
                    <TableHead className="text-right">Est. cost</TableHead>
                    <TableHead className="text-right">Updated</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.recentConversations.map((conv) => (
                    <TableRow
                      key={conv.id}
                      className="cursor-pointer"
                      onClick={() => void openDrilldown(conv.id)}
                    >
                      <TableCell className="max-w-xs truncate font-medium">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            void openDrilldown(conv.id);
                          }}
                          className="max-w-full truncate text-left underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          {conv.title}
                        </button>
                      </TableCell>
                      <TableCell>{conv.questionCategory}</TableCell>
                      <TableCell>
                        <SentimentBadge label={conv.sentimentLabel} />
                      </TableCell>
                      <TableCell>
                        <SourceBadge source={conv.sentimentSource} />
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {formatTokens(conv.totalInputTokens)} /{" "}
                        {formatTokens(conv.totalOutputTokens)}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {formatUsd(conv.totalCostUsd)}
                      </TableCell>
                      <TableCell className="text-right text-xs text-muted-foreground tabular-nums">
                        {formatDateTime(conv.updatedAt)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </>
      ) : null}

      {/* Conversation drilldown Sheet */}
      <Sheet
        open={Boolean(selectedConvId)}
        onOpenChange={(open) => {
          if (!open) setSelectedConvId(null);
        }}
      >
        <SheetContent side="right" className="flex w-full max-w-xl flex-col gap-4 overflow-y-auto p-5">
          <SheetHeader className="p-0 text-left">
            <SheetTitle>
              {drilldown?.conversation.title ?? "Conversation details"}
            </SheetTitle>
            <SheetDescription>
              Full turn-by-turn breakdown and logged LLM usage events.
            </SheetDescription>
          </SheetHeader>
          <Separator />

          {drillLoading ? (
            <div className="flex flex-col gap-3">
              <Skeleton className="h-16 w-full" />
              <Skeleton className="h-24 w-full" />
            </div>
          ) : drillError ? (
            <Alert>
              <AlertCircleIcon aria-hidden="true" />
              <AlertTitle>Restricted to session owner</AlertTitle>
              <AlertDescription>{drillError}</AlertDescription>
            </Alert>
          ) : drilldown ? (
            <div className="flex flex-col gap-5">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="outline">
                  {drilldown.conversation.questionCategory}
                </Badge>
                <SentimentBadge label={drilldown.conversation.sentimentLabel} />
                <SourceBadge source={drilldown.conversation.sentimentSource} />
                <Badge variant="secondary" className="tabular-nums">
                  {formatUsd(drilldown.conversation.totalCostUsd)}
                </Badge>
              </div>

              <div className="flex flex-col gap-2">
                <h2 className="font-heading text-sm font-semibold">Messages</h2>
                {drilldown.messages.length === 0 ? (
                  <p className="text-xs text-muted-foreground">No messages yet.</p>
                ) : (
                  <div className="flex flex-col gap-2">
                    {drilldown.messages.map((m) => (
                      <div key={m.id} className="rounded-lg border bg-card p-3 text-sm">
                        <div className="mb-1 flex items-center justify-between text-xs text-muted-foreground">
                          <span className="font-medium text-foreground">
                            {m.role === "user" ? "User" : "Assistant"}
                          </span>
                          <span className="tabular-nums">{formatDateTime(m.createdAt)}</span>
                        </div>
                        <p className="whitespace-pre-wrap text-xs leading-relaxed">
                          {m.content}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex flex-col gap-2">
                <h2 className="font-heading text-sm font-semibold">
                  Logged LLM usage events
                </h2>
                {drilldown.usageEvents.length === 0 ? (
                  <p className="text-xs text-muted-foreground">
                    No usage events recorded for this conversation.
                  </p>
                ) : (
                  <div className="overflow-x-auto rounded-lg border">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Stage</TableHead>
                          <TableHead>Model</TableHead>
                          <TableHead className="text-right">In / Out</TableHead>
                          <TableHead className="text-right">Cost</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {drilldown.usageEvents.map((ev) => (
                          <TableRow key={ev.id}>
                            <TableCell className="text-xs">
                              {stageLabel(ev.stage)}
                            </TableCell>
                            <TableCell className="text-xs text-muted-foreground">
                              {ev.model}
                            </TableCell>
                            <TableCell className="text-right text-xs tabular-nums">
                              {ev.inputTokens} / {ev.outputTokens}
                            </TableCell>
                            <TableCell className="text-right text-xs tabular-nums">
                              {formatUsd(ev.estimatedCostUsd)}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                )}
              </div>
            </div>
          ) : null}
        </SheetContent>
      </Sheet>
      </div>
    </div>
  );
}
