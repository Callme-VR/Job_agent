"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  ActivityIcon,
  BarChart3Icon,
  CheckCircle2Icon,
  FrownIcon,
  MehIcon,
  MessageSquarePlusIcon,
  MessageSquareTextIcon,
  MoonIcon,
  RefreshCwIcon,
  SmileIcon,
  SunIcon,
  Trash2Icon,
  XCircleIcon,
} from "lucide-react";
import { fetchHealth, type HealthResponse, type SentimentLabel } from "@/lib/api";
import { sentimentDisplay } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useConversations } from "@/components/conversations-context";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupAction,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuAction,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSkeleton,
  SidebarRail,
  SidebarSeparator,
  useSidebar,
} from "@/components/ui/sidebar";
import { toast } from "@/components/ui/toast";

const NAV_ITEMS = [
  { href: "/", label: "Chat", icon: MessageSquareTextIcon },
  { href: "/dashboard", label: "Analytics", icon: BarChart3Icon },
] as const;

function SentimentMiniIcon({ label }: { label: SentimentLabel | null | undefined }) {
  if (label === "happy") return <SmileIcon className="size-3 shrink-0" aria-hidden="true" />;
  if (label === "neutral") return <MehIcon className="size-3 shrink-0" aria-hidden="true" />;
  if (label === "not_happy") return <FrownIcon className="size-3 shrink-0" aria-hidden="true" />;
  return null;
}

export function AppSidebar() {
  const pathname = usePathname();
  const router = useRouter();
  const { setOpenMobile, isMobile } = useSidebar();
  const {
    conversations,
    activeId,
    loadingList,
    listError,
    refreshConversations,
    setActiveId,
    createNewConversation,
    removeConversation,
  } = useConversations();

  const [dark, setDark] = React.useState(false);
  const [health, setHealth] = React.useState<HealthResponse | null>(null);
  const [healthError, setHealthError] = React.useState<string | null>(null);
  const [healthLoading, setHealthLoading] = React.useState(false);
  const [creating, setCreating] = React.useState(false);

  React.useEffect(() => {
    setDark(document.documentElement.classList.contains("dark"));
  }, []);

  const loadHealth = React.useCallback(async () => {
    setHealthLoading(true);
    setHealthError(null);
    try {
      const data = await fetchHealth();
      setHealth(data);
    } catch (err) {
      setHealthError(err instanceof Error ? err.message : "Could not load status");
    } finally {
      setHealthLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void loadHealth();
  }, [loadHealth]);

  function toggleTheme() {
    const next = !dark;
    setDark(next);
    document.documentElement.classList.toggle("dark", next);
    try {
      localStorage.setItem("alumnx-theme", next ? "dark" : "light");
    } catch {
      // Ignore storage errors in restricted contexts
    }
  }

  async function handleNewChat() {
    if (creating) return;
    setCreating(true);
    try {
      await createNewConversation();
      toast.add({ type: "success", title: "New chat started" });
      if (isMobile) setOpenMobile(false);
      if (pathname !== "/") router.push("/");
    } catch (err) {
      toast.add({
        type: "error",
        title: "Could not start chat",
        description: err instanceof Error ? err.message : "Try again in a moment.",
      });
    } finally {
      setCreating(false);
    }
  }

  function handleSelectConversation(id: string) {
    setActiveId(id);
    if (isMobile) setOpenMobile(false);
    if (pathname !== "/") router.push("/");
  }

  async function handleDeleteConversation(id: string, title: string) {
    try {
      await removeConversation(id);
      toast.add({ type: "success", title: "Conversation deleted", description: title });
    } catch (err) {
      toast.add({
        type: "error",
        title: "Delete failed",
        description: err instanceof Error ? err.message : "Try again.",
      });
    }
  }

  const checkEntries = health?.checks ? Object.entries(health.checks) : [];
  const connectedCount = checkEntries.filter(([, value]) => value.ok).length;
  const allHealthy = checkEntries.length > 0 && connectedCount === checkEntries.length;

  return (
    <Sidebar variant="inset" collapsible="icon">
      <SidebarHeader className="flex h-14 justify-center px-2 py-0">
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton
              size="lg"
              render={<Link href="/" onClick={() => isMobile && setOpenMobile(false)} />}
              tooltip="Alumnx AI Labs"
              className="h-10 gap-2.5 px-2 data-active:bg-transparent group-data-[collapsible=icon]:size-10! group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:p-0!"
            >
              <span
                aria-hidden="true"
                className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-sidebar-primary text-xs font-semibold text-sidebar-primary-foreground"
              >
                AX
              </span>
              <span className="min-w-0 flex-1 truncate font-heading text-sm font-semibold leading-none tracking-tight text-sidebar-foreground group-data-[collapsible=icon]:hidden">
                Alumnx AI Labs
              </span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>

      <SidebarContent className="gap-1">
        {/* Primary navigation */}
        <SidebarGroup className="px-2 py-2">
          <SidebarGroupLabel className="px-2">Workspace</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu className="gap-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active =
                  item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
                return (
                  <SidebarMenuItem key={item.href}>
                    <SidebarMenuButton
                      render={
                        <Link
                          href={item.href}
                          aria-current={active ? "page" : undefined}
                          onClick={() => isMobile && setOpenMobile(false)}
                        />
                      }
                      isActive={active}
                      tooltip={item.label}
                      className={cn(
                        "h-10 gap-2.5 px-2.5 font-medium transition-colors md:h-9",
                        active &&
                          "bg-sidebar-accent font-semibold text-sidebar-accent-foreground ring-1 ring-inset ring-sidebar-border [&_svg]:text-sidebar-primary",
                      )}
                    >
                      <Icon aria-hidden="true" />
                      <span>{item.label}</span>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                );
              })}

              <SidebarMenuItem>
                <SidebarMenuButton
                  onClick={() => void handleNewChat()}
                  disabled={creating}
                  tooltip="New chat"
                  className="h-10 gap-2.5 px-2.5 font-medium md:h-9"
                >
                  <MessageSquarePlusIcon aria-hidden="true" />
                  <span>{creating ? "Starting..." : "New chat"}</span>
                </SidebarMenuButton>
              </SidebarMenuItem>
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>

        <SidebarSeparator />

        {/* Live persisted conversations (hidden gracefully in collapsed icon rail) */}
        <SidebarGroup className="min-h-0 flex-1 px-2 py-2 group-data-[collapsible=icon]:hidden">
          <SidebarGroupLabel className="px-2 pr-8">Conversations</SidebarGroupLabel>
          <SidebarGroupAction
            type="button"
            onClick={() => void refreshConversations()}
            aria-label="Refresh conversations"
            title="Refresh conversations"
            className="top-2.5 right-2 size-7"
          >
            <RefreshCwIcon aria-hidden="true" />
          </SidebarGroupAction>
          <SidebarGroupContent className="min-h-0 flex-1 overflow-y-auto pt-1">
            {loadingList ? (
              <SidebarMenu className="gap-1">
                <SidebarMenuItem>
                  <SidebarMenuSkeleton showIcon />
                </SidebarMenuItem>
                <SidebarMenuItem>
                  <SidebarMenuSkeleton showIcon />
                </SidebarMenuItem>
                <SidebarMenuItem>
                  <SidebarMenuSkeleton showIcon />
                </SidebarMenuItem>
              </SidebarMenu>
            ) : listError ? (
              <div className="flex flex-col gap-2 rounded-lg border border-sidebar-border bg-background/60 p-3 text-xs">
                <span className="font-medium text-destructive">Failed to load chats</span>
                <span className="text-muted-foreground">{listError}</span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => void refreshConversations()}
                  className="h-8"
                >
                  Try again
                </Button>
              </div>
            ) : conversations.length === 0 ? (
              <p className="px-2.5 py-4 text-xs leading-relaxed text-sidebar-foreground/65">
                No conversations yet. Start a chat or upload a resume to save history
                here.
              </p>
            ) : (
              <SidebarMenu className="gap-1">
                {conversations.map((conv) => {
                  const selected = pathname === "/" && conv.id === activeId;
                  return (
                    <SidebarMenuItem key={conv.id}>
                      <SidebarMenuButton
                        onClick={() => handleSelectConversation(conv.id)}
                        isActive={selected}
                        className={cn(
                          "h-auto min-h-12 flex-col items-start gap-1 px-2.5 py-2 pr-8",
                          selected &&
                            "bg-sidebar-accent text-sidebar-accent-foreground ring-1 ring-inset ring-sidebar-border",
                        )}
                      >
                        <span className="w-full truncate text-[13px] font-medium leading-snug">
                          {conv.title}
                        </span>
                        <div className="flex w-full min-w-0 items-center gap-1.5 text-[11px] leading-none text-sidebar-foreground/65">
                          <span className="truncate">{conv.questionCategory}</span>
                          {conv.sentimentLabel ? (
                            <span
                              className="inline-flex shrink-0 items-center text-sidebar-foreground/75"
                              title={sentimentDisplay(conv.sentimentLabel)}
                              aria-label={sentimentDisplay(conv.sentimentLabel)}
                            >
                              <SentimentMiniIcon label={conv.sentimentLabel} />
                            </span>
                          ) : null}
                        </div>
                      </SidebarMenuButton>
                      <SidebarMenuAction
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleDeleteConversation(conv.id, conv.title);
                        }}
                        aria-label={`Delete conversation ${conv.title}`}
                        className="top-1/2 right-1.5 size-7 -translate-y-1/2 opacity-100 text-sidebar-foreground/60 hover:text-destructive md:opacity-0 md:group-focus-within/menu-item:opacity-100 md:group-hover/menu-item:opacity-100"
                      >
                        <Trash2Icon className="size-3.5" aria-hidden="true" />
                      </SidebarMenuAction>
                    </SidebarMenuItem>
                  );
                })}
              </SidebarMenu>
            )}
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>

      <SidebarSeparator />

      <SidebarFooter className="p-2">
        <SidebarMenu className="gap-1">
          <SidebarMenuItem>
            <Sheet>
              <SheetTrigger
                render={
                  <SidebarMenuButton
                    onClick={() => void loadHealth()}
                    aria-label={
                      checkEntries.length > 0
                        ? `Backend status: ${connectedCount} of ${checkEntries.length} services ready`
                        : "Inspect backend service status"
                    }
                    title={
                      checkEntries.length > 0
                        ? `Backend: ${connectedCount}/${checkEntries.length} ready`
                        : "Backend status"
                    }
                    className="h-10 gap-2.5 px-2.5 md:h-9"
                  />
                }
              >
                <ActivityIcon aria-hidden="true" />
                <span className="flex-1 truncate">
                  {checkEntries.length > 0
                    ? `${connectedCount}/${checkEntries.length} services`
                    : "System status"}
                </span>
                {checkEntries.length > 0 ? (
                  <span
                    aria-hidden="true"
                    className={cn(
                      "mr-0.5 size-2 shrink-0 rounded-full group-data-[collapsible=icon]:hidden",
                      allHealthy ? "bg-[var(--chart-2)]" : "bg-destructive",
                    )}
                  />
                ) : null}
              </SheetTrigger>
              <SheetContent side="right" className="flex w-full max-w-sm flex-col gap-4 p-5">
                <SheetHeader className="p-0 text-left">
                  <SheetTitle>Backend service status</SheetTitle>
                  <SheetDescription>
                    Live health report from the deployed Neon Function and connected
                    PostgreSQL database.
                  </SheetDescription>
                </SheetHeader>
                <Separator />

                {healthLoading ? (
                  <p className="text-sm text-muted-foreground">Checking live services...</p>
                ) : healthError ? (
                  <p className="text-sm text-destructive">{healthError}</p>
                ) : checkEntries.length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    No status details returned yet.
                  </p>
                ) : (
                  <div className="flex flex-col gap-3">
                    {checkEntries.map(([name, info]) => {
                      const labels: Record<string, string> = {
                        postgres: "Lakebase Postgres",
                        objectStorage: "Neon Object Storage",
                        gemini: "Google Gemini API",
                        realtime: "Neon Realtime",
                        alumnxMcp: "Alumnx Jobs MCP",
                      };
                      const detailText = Array.isArray(info.detail)
                        ? info.detail.join(", ")
                        : info.detail;
                      return (
                        <div
                          key={name}
                          className="flex items-start justify-between gap-3 rounded-lg border bg-card p-3"
                        >
                          <div className="flex min-w-0 flex-col gap-0.5">
                            <span className="text-sm font-medium">
                              {labels[name] ?? name}
                            </span>
                            {detailText ? (
                              <span className="break-words text-xs text-muted-foreground">
                                {detailText}
                              </span>
                            ) : null}
                          </div>
                          <Badge
                            variant={info.ok ? "secondary" : "outline"}
                            className="shrink-0 gap-1"
                          >
                            {info.ok ? (
                              <CheckCircle2Icon className="size-3" aria-hidden="true" />
                            ) : (
                              <XCircleIcon className="size-3" aria-hidden="true" />
                            )}
                            {info.ok ? "Ready" : "Setup"}
                          </Badge>
                        </div>
                      );
                    })}
                    {health?.services?.neonBranch ? (
                      <p className="text-xs text-muted-foreground">
                        Connected branch:{" "}
                        <span className="font-medium text-foreground">
                          {health.services.neonBranch}
                        </span>
                      </p>
                    ) : null}
                  </div>
                )}

                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => void loadHealth()}
                  disabled={healthLoading}
                  className="mt-auto h-10"
                >
                  {healthLoading ? "Refreshing..." : "Refresh status"}
                </Button>
              </SheetContent>
            </Sheet>
          </SidebarMenuItem>

          <SidebarMenuItem>
            <SidebarMenuButton
              onClick={toggleTheme}
              tooltip={dark ? "Switch to light mode" : "Switch to dark mode"}
              aria-label={dark ? "Switch to light mode" : "Switch to dark mode"}
              className="h-10 gap-2.5 px-2.5 md:h-9"
            >
              {dark ? <SunIcon aria-hidden="true" /> : <MoonIcon aria-hidden="true" />}
              <span>{dark ? "Light mode" : "Dark mode"}</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>

      <SidebarRail />
    </Sidebar>
  );
}
