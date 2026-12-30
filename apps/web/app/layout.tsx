import type { Metadata } from "next";
import { Figtree, Inter } from "next/font/google";
import { cn } from "@/lib/utils";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Toaster } from "@/components/ui/toast";
import { AppHeader } from "@/components/app-header";
import "./globals.css";

const interHeading = Inter({ subsets: ["latin"], variable: "--font-heading" });
const figtree = Figtree({ subsets: ["latin"], variable: "--font-sans" });

export const metadata: Metadata = {
  title: "Alumnx AI Labs Assistant",
  description:
    "Explore Alumnx AI Labs programs, match your resume to live job openings, and review conversation sentiment, tokens, and costs.",
};

const themeInitScript = `(function () {
  try {
    var saved = localStorage.getItem("alumnx-theme");
    if (saved === "dark" || (!saved && window.matchMedia("(prefers-color-scheme: dark)").matches)) {
      document.documentElement.classList.add("dark");
    } else {
      document.documentElement.classList.remove("dark");
    }
  } catch (e) {}
})();`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={cn("font-sans", figtree.variable, interHeading.variable)}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body className="flex min-h-dvh flex-col bg-background text-foreground">
        <TooltipProvider>
          <Toaster>
            <AppHeader />
            <div className="flex min-h-0 flex-1 flex-col">{children}</div>
          </Toaster>
        </TooltipProvider>
      </body>
    </html>
  );
}
