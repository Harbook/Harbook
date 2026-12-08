import * as Sentry from "@sentry/nextjs";

/**
 * Next.js instrumentation hook. Runs once per runtime (node + edge).
 *
 * In development we skip everything:
 *  - Sentry adds minutes to cold start.
 *  - Local errors are already visible in the terminal.
 *  - We still export `onRequestError` as a no-op to keep the API stable.
 */

const isDev = process.env.NODE_ENV === "development";
const hasDsn = Boolean(process.env.SENTRY_DSN);
const shouldInit = !isDev && hasDsn;

export async function register() {
  if (!shouldInit) return;

  if (process.env.NEXT_RUNTIME === "nodejs") {
    await import("../sentry.server.config");
  }

  if (process.env.NEXT_RUNTIME === "edge") {
    await import("../sentry.edge.config");
  }
}

// In dev we use a no-op to avoid importing Sentry's error machinery.
export const onRequestError = shouldInit
  ? Sentry.captureRequestError
  : (_err: unknown) => undefined;
