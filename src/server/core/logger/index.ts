import pino, { type Logger } from "pino";
import { env } from "@/config/env";

/**
 * Structured logger (pino).
 *
 * IMPORTANT: we do NOT create a new transport per module. Every `createLogger`
 * call just returns a cheap child of ONE shared root logger, which is what
 * fixes the `MaxListenersExceededWarning` you were seeing in dev.
 *
 * In development we pipe to `pino-pretty` via the `transport` option ONCE
 * for the root logger. In production we emit newline-delimited JSON so log
 * aggregators (Datadog, Loki, CloudWatch) can parse it natively.
 */

const globalForLogger = globalThis as unknown as {
  rootLogger: Logger | undefined;
};

function createRoot(): Logger {
  if (env.NODE_ENV === "development") {
    return pino({
      level: env.LOG_LEVEL ?? "debug",
      base: { app: "Harbook", env: env.NODE_ENV },
      timestamp: pino.stdTimeFunctions.isoTime,
      redact: {
        paths: [
          "req.headers.authorization",
          "req.headers.cookie",
          "password",
          "*.password",
          "passwordHash",
          "*.passwordHash",
          "token",
          "*.token",
          "refreshToken",
          "*.refreshToken",
          "secret",
          "*.secret",
          "apiKey",
          "*.apiKey",
          "credentials",
          "*.credentials",
          "credentialsEncrypted",
          "*.credentialsEncrypted",
          "twoFactorSecret",
          "*.twoFactorSecret",
        ],
        censor: "[redacted]",
      },
      transport: {
        target: "pino-pretty",
        options: {
          colorize: true,
          translateTime: "SYS:standard",
          ignore: "pid,hostname,app,env",
          singleLine: false,
        },
      },
    });
  }

  // Production / test: JSON only.
  return pino({
    level: env.LOG_LEVEL ?? "info",
    base: { app: "Harbook", env: env.NODE_ENV },
    timestamp: pino.stdTimeFunctions.isoTime,
    redact: {
      paths: [
        "password",
        "passwordHash",
        "token",
        "refreshToken",
        "secret",
        "apiKey",
        "credentials",
        "credentialsEncrypted",
        "twoFactorSecret",
        "*.password",
        "*.passwordHash",
        "*.token",
        "*.refreshToken",
        "*.secret",
        "*.apiKey",
        "*.credentials",
        "*.credentialsEncrypted",
        "*.twoFactorSecret",
      ],
      censor: "[redacted]",
    },
  });
}

export const logger: Logger = globalForLogger.rootLogger ?? createRoot();

if (env.NODE_ENV !== "production") {
  globalForLogger.rootLogger = logger;
}

/** Cheap child logger — shares the parent's single output stream. */
export function createLogger(module: string): Logger {
  return logger.child({ module });
}

export type { Logger };
