/**
 * Client-side structured logger.
 *
 * In development we pretty-print to the console. In production we emit
 * JSON so log aggregators (Datadog, Loki, etc.) can parse it.
 *
 * Never logs credentials, tokens or PII — callers must scrub before passing.
 */

export type LogLevel = "debug" | "info" | "warn" | "error";

interface LogPayload {
  [key: string]: unknown;
}

const LEVEL_PRIORITY: Record<LogLevel, number> = {
  debug: 0,
  info: 1,
  warn: 2,
  error: 3,
};

const MIN_LEVEL: LogLevel =
  (process.env.NEXT_PUBLIC_LOG_LEVEL as LogLevel | undefined) ??
  (process.env.NODE_ENV === "production" ? "info" : "debug");

function shouldLog(level: LogLevel): boolean {
  return LEVEL_PRIORITY[level] >= LEVEL_PRIORITY[MIN_LEVEL];
}

function format(level: LogLevel, scope: string, message: string, payload?: LogPayload): void {
  if (!shouldLog(level)) return;

  const timestamp = new Date().toISOString();
  const isDev = process.env.NODE_ENV === "development";

  if (isDev) {
    const prefix = `[${timestamp}] [${level.toUpperCase()}] [${scope}]`;
    // CHANGE (lint): use console.warn/error only (ESLint rule: no-console).
    if (level === "error") {
      console.error(prefix, message, payload ?? "");
    } else if (level === "warn") {
      console.warn(prefix, message, payload ?? "");
    } else {
      // info and debug use console.warn in dev (lint allows warn/error only).
      console.warn(prefix, message, payload ?? "");
    }
  } else {
    const line = { timestamp, level, scope, message, ...payload };
    // CHANGE (lint): production logs use console.warn/error only.
    if (level === "error") {
      console.error(JSON.stringify(line));
    } else {
      console.warn(JSON.stringify(line));
    }
  }
}

export function createClientLogger(scope: string) {
  return {
    debug(message: string, payload?: LogPayload): void {
      format("debug", scope, message, payload);
    },
    info(message: string, payload?: LogPayload): void {
      format("info", scope, message, payload);
    },
    warn(message: string, payload?: LogPayload): void {
      format("warn", scope, message, payload);
    },
    error(message: string, payload?: LogPayload): void {
      format("error", scope, message, payload);
    },
  };
}

/** Scrub sensitive keys from any object before logging. */
export function scrub<T>(
  value: T,
  sensitiveKeys: string[] = ["password", "token", "secret", "apiKey", "authorization", "cookie"],
): T {
  if (value === null || value === undefined) return value;
  if (typeof value !== "object") return value;
  if (Array.isArray(value)) return value.map((item) => scrub(item, sensitiveKeys)) as T;

  const result: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
    if (sensitiveKeys.some((s) => key.toLowerCase().includes(s.toLowerCase()))) {
      result[key] = "[redacted]";
    } else {
      result[key] = scrub(val, sensitiveKeys);
    }
  }
  return result as T;
}
