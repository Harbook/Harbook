// This file configures the initialization of Sentry on the server.
// https://docs.sentry.io/platforms/javascript/guides/nextjs/

import * as Sentry from "@sentry/nextjs";

const dsn = process.env.SENTRY_DSN;

if (!dsn) {
  // Sentry disabled — skip initialisation entirely.
  // eslint-disable-next-line no-console
  console.debug("[sentry] SENTRY_DSN not configured — skipping init");
} else {
  Sentry.init({
    dsn,

    environment: process.env.NODE_ENV,
    release: process.env.npm_package_version ?? "1.0.0",

    tracesSampleRate: process.env.NODE_ENV === "production" ? 0.1 : 1.0,

    // Required by the new tunnel API (replaces deprecated tunnelRoute in next.config).
    integrations: [Sentry.serveTunnelIntegration()],

    dataCollection: {
      userInfo: false,
      graphQL: { document: false, variables: false },
      genAI: { inputs: false, outputs: false },
      databaseQueryData: false,
      queues: false,
      httpBodies: [],
      httpHeaders: {
        deny: [
          "forwarded",
          "-ip",
          "remote-",
          "via",
          "-user",
          "authorization",
          "cookie",
          "stripe-signature",
        ],
      },
      cookies: { deny: ["forwarded", "-ip", "remote-", "via", "-user"] },
      urlQueryParams: { deny: ["forwarded", "-ip", "remote-", "via", "-user"] },
    },

    beforeSend(event) {
      // Scrub credentials before they ever leave the process.
      if (event.request?.headers) {
        for (const header of ["authorization", "cookie", "stripe-signature", "x-api-key"]) {
          if (header in event.request.headers) {
            event.request.headers[header] = "[redacted]";
          }
        }
      }
      if (event.extra && typeof event.extra === "object") {
        const extra = event.extra as Record<string, unknown>;
        for (const key of [
          "password",
          "passwordHash",
          "token",
          "secret",
          "apiKey",
          "credentials",
          "STRIPE_SECRET_KEY",
          "HF_TOKEN",
          "ANTHROPIC_API_KEY",
        ]) {
          if (key in extra) extra[key] = "[redacted]";
        }
      }
      return event;
    },

    ignoreErrors: [
      // Noise we don't need to see in Sentry.
      "ResizeObserver loop limit exceeded",
      "Non-Error promise rejection captured",
      /Loading chunk \d+ failed/,
      "Network request failed",
      "Failed to fetch",
    ],
  });
}
