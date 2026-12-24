"use client";

import type { ReactNode } from "react";
import { useAuth, useRequireAuth } from "@/hooks/use-auth";
import { Spinner } from "@/components/ui/spinner";
import { MessagesAppShell } from "@/components/messages/messages-app-shell";

/**
 * CHANGE (messaging-ui): dedicated route group for the messaging experience.
 *
 * Previously /messages lived inside the (dashboard) group, so the platform
 * header + navigation sidebar wrapped the chat shell — producing TWO headers
 * and TWO sidebars, and squeezing the thread into a fraction of the viewport
 * (which also caused page-level scrollbars on top of the thread's own scroll).
 *
 * Route groups do not affect the URL: /messages and /messages/[id] resolve
 * exactly as before, and the edge middleware still guards the /messages
 * prefix. This layout intentionally renders NO platform chrome — the chat
 * shell owns the full viewport (h-dvh), like a dedicated messenger.
 *
 * All global providers (QueryClient, Toast, Auth, next-intl, Theme, Branding)
 * live in the [locale] root layout, so they still wrap this group.
 *
 * The auth gate below mirrors (dashboard)/layout.tsx exactly: moving out of
 * that group means we lose its useRequireAuth() gate, so it is replicated
 * here (spinner while the session resolves, redirect handled by the hook).
 */
export default function MessagesLayout({ children }: { children: ReactNode }) {
  const status = useRequireAuth();
  const { user } = useAuth();

  if (status !== "authenticated" || !user) {
    return (
      <div className="flex min-h-dvh items-center justify-center">
        <Spinner size="lg" />
      </div>
    );
  }

  return <MessagesAppShell>{children}</MessagesAppShell>;
}
