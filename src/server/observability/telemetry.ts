import { customAlphabet } from "nanoid";
import { env } from "@/config/env";
import { metrics } from "@/server/observability/metrics";

/**
 * Distributed-tracing-lite: every API request receives a stable trace id
 * that we thread through logger contexts, outbound calls and the response
 * header (`x-trace-id`). Cheap enough to run everywhere, good enough to
 * correlate logs across services when you grow beyond one host.
 */

const traceAlphabet = "abcdefghijklmnopqrstuvwxyz0123456789";
const makeTraceId = customAlphabet(traceAlphabet, 16);

export interface TelemetryContext {
  traceId: string;
  spanId: string;
  parentSpanId?: string;
  operation: string;
  attributes: Record<string, string | number | boolean>;
  startedAt: number;
}

export function startSpan(operation: string, parent?: TelemetryContext): TelemetryContext {
  return {
    traceId: parent?.traceId ?? makeTraceId(),
    spanId: makeTraceId(),
    parentSpanId: parent?.spanId,
    operation,
    attributes: {},
    startedAt: Date.now(),
  };
}

export function setAttribute(
  ctx: TelemetryContext,
  key: string,
  value: string | number | boolean,
): void {
  ctx.attributes[key] = value;
}

export function endSpan(
  ctx: TelemetryContext,
  result: { success?: boolean; status?: number; error?: string } = {},
): { durationMs: number } {
  const durationMs = Date.now() - ctx.startedAt;
  const success = result.success ?? result.error === undefined;

  metrics.observe(
    "trace_span_duration_ms",
    durationMs,
    "Duration of a telemetry span in milliseconds.",
  );
  metrics.inc(
    success ? "trace_spans_success_total" : "trace_spans_error_total",
    1,
    "Count of telemetry spans grouped by outcome.",
  );

  return { durationMs };
}

/** HTTP response headers attached to every API call. */
export function traceResponseHeaders(ctx: TelemetryContext): Record<string, string> {
  const headers: Record<string, string> = {
    "x-trace-id": ctx.traceId,
    "x-span-id": ctx.spanId,
  };
  if (ctx.parentSpanId) headers["x-parent-span-id"] = ctx.parentSpanId;
  if (env.NODE_ENV !== "production") {
    headers["x-env"] = env.NODE_ENV;
  }
  return headers;
}

/** Headers to forward on outbound fetch calls (best-effort). */
export function tracePropagationHeaders(ctx: TelemetryContext): Record<string, string> {
  return {
    "x-trace-id": ctx.traceId,
    "x-span-id": ctx.spanId,
    traceparent: `00-${ctx.traceId}-${ctx.spanId}-01`,
  };
}
