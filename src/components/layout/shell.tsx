"use client";

import { type ReactNode } from "react";
import { Sidebar } from "./sidebar";
import { Header } from "./header";
import { cn } from "@/lib/utils";

export interface ShellProps {
  children: ReactNode;
  className?: string;
}

/**
 * Main application shell for authenticated dashboard pages.
 * Combines the header, sidebar, and main content area.
 */
export function Shell({ children, className }: ShellProps) {
  return (
    <div className="flex min-h-dvh bg-muted/20">
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col">
        <Header />
        <main className={cn("min-w-0 flex-1 p-4 md:p-8", className)}>{children}</main>
      </div>
    </div>
  );
}
