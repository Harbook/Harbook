import * as Sentry from "@sentry/nextjs";

const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN;
const isDev = process.env.NODE_ENV === "development";

// Skip Sentry entirely in development for fast refresh.
if (dsn && !isDev) {
  Sentry.init({
    dsn,
    environment: process.env.NODE_ENV,
    release: process.env.npm_package_version ?? "1.0.0",
    tracesSampleRate: 0.1,
    replaysSessionSampleRate: 0,
    replaysOnErrorSampleRate: 1.0,
    integrations: [Sentry.replayIntegration()],
    tunnel: true, // replaces deprecated tunnelRoute; routes events through same-origin endpoint
    dataCollection: {
      userInfo: false,
      graphQL: { document: false, variables: false },
      genAI: { inputs: false, outputs: false },
      databaseQueryData: false,
      queues: false,
      httpBodies: [],
      httpHeaders: {
        deny: ["forwarded", "-ip", "remote-", "via", "-user", "authorization", "cookie"],
      },
      cookies: { deny: ["forwarded", "-ip", "remote-", "via", "-user"] },
      urlQueryParams: { deny: ["forwarded", "-ip", "remote-", "via", "-user"] },
    },
    ignoreErrors: [
      "ResizeObserver loop limit exceeded",
      "Non-Error promise rejection captured",
      /Loading chunk \d+ failed/,
      "Network request failed",
      "Failed to fetch",
      /^chrome-extension:\/\//,
      /^moz-extension:\/\//,
    ],
  });
}

export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;
