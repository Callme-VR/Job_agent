"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ActivityIcon,
  BarChart3Icon,
  CheckCircle2Icon,
  MessageSquareTextIcon,
  XCircleIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { fetchHealth, type HealthResponse } from "@/lib/api";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { Separator } from "@/components/ui/separator";
import { ThemeToggle } from "@/components/theme-toggle";

const NAV_ITEMS = [
  { href: "/", label: "Chat", icon: MessageSquareTextIcon },
  { href: "/dashboard", label: "Analytics", icon: BarChart3Icon },
] as const;

export function AppHeader() {
  const pathname = usePathname();
  const [health, setHealth] = React.useState<HealthResponse | null>(null);
  const [healthError, setHealthError] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(false);

  const loadHealth = React.useCallback(async () => {
    setLoading(true);
    setHealthError(null);
    try {
      const data = await fetchHealth();
      setHealth(data);
    } catch (err) {
      setHealthError(err instanceof Error ? err.message : "Could not load status");
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void loadHealth();
  }, [loadHealth]);

  const checkEntries = health?.checks ? Object.entries(health.checks) : [];
  const connectedCount = checkEntries.filter(([, value]) => value.ok).length;

  return (
    <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center justify-between gap-2 border-b bg-background px-3 sm:px-5">
      <div className="flex min-w-0 items-center gap-3 sm:gap-5">
        <Link
          href="/"
          className="flex min-w-0 items-center gap-2 rounded-md py-1 pr-1 outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <span
            aria-hidden="true"
            className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary text-xs font-semibold text-primary-foreground"
          >
            AX
          </span>
          <span className="flex min-w-0 flex-col leading-tight">
            <span className="truncate font-heading text-sm font-semibold tracking-tight">
              Alumnx AI Labs
            </span>
            <span className="hidden truncate text-[11px] text-muted-foreground sm:block">
              FDE Assistant
            </span>
          </span>
        </Link>

        <nav aria-label="Primary" className="flex items-center gap-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active =
              item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex h-10 items-center gap-2 rounded-md px-3 text-sm transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  active
                    ? "bg-muted font-semibold text-foreground"
                    : "font-medium text-muted-foreground hover:bg-muted/60 hover:text-foreground",
                )}
              >
                <Icon className="size-4 shrink-0" aria-hidden="true" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>
      </div>

      <div className="flex shrink-0 items-center gap-1 sm:gap-2">
        <Sheet>
          <SheetTrigger
            render={
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-10 gap-1.5 px-2.5 sm:px-3"
                onClick={() => void loadHealth()}
                aria-label="Inspect live Neon backend status"
              />
            }
          >
            <ActivityIcon data-icon="inline-start" aria-hidden="true" />
            <span className="hidden sm:inline">
              {checkEntries.length > 0
                ? `${connectedCount}/${checkEntries.length} services`
                : "Status"}
            </span>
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

            {loading ? (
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
                    Connected branch: <span className="font-medium text-foreground">{health.services.neonBranch}</span>
                  </p>
                ) : null}
              </div>
            )}

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void loadHealth()}
              disabled={loading}
              className="mt-auto h-10"
            >
              {loading ? "Refreshing..." : "Refresh status"}
            </Button>
          </SheetContent>
        </Sheet>

        <ThemeToggle />
      </div>
    </header>
  );
}
