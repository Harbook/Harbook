import * as Sentry from "@sentry/nextjs";
import { env } from "@/config/env";

/**
 * Sentry integration for Harbook.
 *
 * The Sentry Next.js SDK initialises itself automatically via:
 *   - sentry.server.config.ts (Node runtime)
 *   - sentry.edge.config.ts (Edge runtime)
 *   - instrumentation-client.ts (Browser)
 *   - instrumentation.ts (boot hook)
 *
 * This module only exposes helpers used throughout the codebase.
 * Do NOT call Sentry.init() here — it would conflict with the wizard setup.
 */

function isEnabled(): boolean {
  return Boolean(env.SENTRY_DSN);
}

/** Capture an error that was handled locally but deserves a Sentry trace. */
export function captureHandledError(error: unknown, context?: Record<string, unknown>): void {
  if (!isEnabled()) return;

  Sentry.withScope((scope) => {
    if (context) scope.setExtras(context);
    if (error instanceof Error) {
      Sentry.captureException(error);
    } else {
      Sentry.captureMessage(String(error));
    }
  });
}

/** Tag the current scope with a user id (used in API middleware). */
export function setUser(userId: string | null, email?: string | null): void {
  if (!isEnabled()) return;
  Sentry.setUser(
    userId
      ? {
          id: userId,
          email: email ?? undefined,
        }
      : null,
  );
}

/** Add a breadcrumb for debugging (client or server). */
export function addBreadcrumb(breadcrumb: {
  category?: string;
  message: string;
  level?: "fatal" | "error" | "warning" | "info" | "debug";
  data?: Record<string, unknown>;
}): void {
  if (!isEnabled()) return;
  Sentry.addBreadcrumb(breadcrumb);
}

/** Start a performance span. */
export function startSpan<T>(name: string, op: string, fn: () => T): T {
  if (!isEnabled()) return fn();
  return Sentry.startSpan({ name, op }, fn);
}
