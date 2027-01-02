"use client";

import * as React from "react";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { AppSidebar } from "@/components/app-sidebar";
import { ConversationsProvider } from "@/components/conversations-context";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { Toaster } from "@/components/ui/toast";
import { TooltipProvider } from "@/components/ui/tooltip";

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isChatRoute = pathname === "/";

  return (
    <TooltipProvider>
      <Toaster>
        <ConversationsProvider>
          <SidebarProvider defaultOpen>
            <AppSidebar />
            <SidebarInset
              className={cn(
                "min-w-0 overflow-x-clip md:peer-data-[variant=inset]:border md:peer-data-[variant=inset]:border-border",
                isChatRoute
                  ? "h-dvh max-h-dvh overflow-hidden md:h-[calc(100dvh-1rem)] md:max-h-[calc(100dvh-1rem)]"
                  : "min-h-dvh",
              )}
            >
              {children}
            </SidebarInset>
          </SidebarProvider>
        </ConversationsProvider>
      </Toaster>
    </TooltipProvider>
  );
}
