import * as Sentry from "@sentry/nextjs";
import { env } from "@/config/env";
import { createLogger } from "@/server/core/logger";
import {
  endSpan,
  setAttribute,
  startSpan,
  type TelemetryContext,
} from "@/server/observability/telemetry";

const logger = createLogger("observability:tracing");

const SENTRY_ENABLED = Boolean(env.SENTRY_DSN);

/**
 * High-level tracing helper for multi-step operations.
 *
 * Each step becomes a child span that inherits the parent trace id (custom
 * telemetry) AND a Sentry span (when Sentry is enabled), so a single request
 * fans out into both a tree of correlated log lines and a Sentry performance
 * trace visible in the dashboard.
 */
export async function traceStep<T>(
  parent: TelemetryContext,
  operation: string,
  attributes: Record<string, string | number | boolean>,
  fn: (child: TelemetryContext) => Promise<T>,
): Promise<T> {
  const child = startSpan(operation, parent);
  for (const [key, value] of Object.entries(attributes)) {
    setAttribute(child, key, value);
  }

  logger.info(
    {
      traceId: child.traceId,
      spanId: child.spanId,
      parentSpanId: child.parentSpanId,
      operation,
      attributes,
    },
    "trace step start",
  );

  // Run the inner function inside a Sentry span when available.
  // `attributes` already matches SpanAttributeValue (string | number | boolean)
  // so we pass it directly — no cast needed.
  const runWithSentry = async (): Promise<T> => {
    if (!SENTRY_ENABLED) return fn(child);
    return Sentry.startSpan(
      { name: operation, op: "custom", attributes },
      async () => fn(child),
    );
  };

  try {
    const result = await runWithSentry();
    const { durationMs } = endSpan(child, { success: true });
    logger.info(
      {
        traceId: child.traceId,
        spanId: child.spanId,
        operation,
        durationMs,
        success: true,
      },
      "trace step end",
    );
    return result;
  } catch (error) {
    const { durationMs } = endSpan(child, {
      success: false,
      error: error instanceof Error ? error.message : String(error),
    });
    logger.error(
      {
        traceId: child.traceId,
        spanId: child.spanId,
        operation,
        durationMs,
        success: false,
        error: error instanceof Error ? error.message : String(error),
      },
      "trace step failed",
    );
    throw error;
  }
}

/** Convenience: run a callback inside a fresh top-level trace. */
export async function withTrace<T>(
  operation: string,
  fn: (ctx: TelemetryContext) => Promise<T>,
): Promise<T> {
  const root = startSpan(operation);
  try {
    if (!SENTRY_ENABLED) return await fn(root);
    return await Sentry.startSpan({ name: operation, op: "custom" }, async () => fn(root));
  } finally {
    endSpan(root, { success: true });
  }
}