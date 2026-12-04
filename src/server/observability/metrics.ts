/**
 * Lightweight in-process metrics collector.
 *
 * - Counters, gauges and histograms live in memory per-process.
 * - `/api/v1/metrics` exposes a Prometheus-compatible text dump.
 * - In multi-instance deployments each replica reports its own counters;
 *   aggregation happens in Prometheus / Grafana.
 */

const registry = new Map<string, Metric>();

type MetricKind = "counter" | "gauge" | "histogram";

interface MetricBase {
  kind: MetricKind;
  name: string;
  help?: string;
}

interface Counter extends MetricBase {
  kind: "counter";
  value: number;
}

interface Gauge extends MetricBase {
  kind: "gauge";
  value: number;
}

interface Histogram extends MetricBase {
  kind: "histogram";
  sum: number;
  count: number;
  buckets: Map<number, number>;
}

type Metric = Counter | Gauge | Histogram;

const DEFAULT_BUCKETS = [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10];

function ensure<K extends MetricKind>(
  name: string,
  kind: K,
  help?: string,
  buckets?: number[],
): Extract<Metric, { kind: K }> {
  let metric = registry.get(name);
  if (!metric) {
    if (kind === "counter") {
      metric = { kind: "counter", name, help, value: 0 };
    } else if (kind === "gauge") {
      metric = { kind: "gauge", name, help, value: 0 };
    } else {
      const histogramBuckets = (buckets ?? DEFAULT_BUCKETS).slice().sort((a, b) => a - b);
      metric = {
        kind: "histogram",
        name,
        help,
        sum: 0,
        count: 0,
        buckets: new Map(histogramBuckets.map((bucket) => [bucket, 0])),
      };
    }
    registry.set(name, metric);
  }
  return metric as Extract<Metric, { kind: K }>;
}

export const metrics = {
  /** Increment a counter by a non-negative delta. */
  inc(name: string, delta = 1, help?: string): void {
    if (delta < 0) return;
    const counter = ensure(name, "counter", help);
    counter.value += delta;
  },

  /** Set a gauge to an absolute value. */
  set(name: string, value: number, help?: string): void {
    ensure(name, "gauge", help).value = value;
  },

  /** Increment or decrement a gauge. */
  gaugeDelta(name: string, delta: number, help?: string): void {
    ensure(name, "gauge", help).value += delta;
  },

  /** Record a duration / size sample into a histogram. */
  observe(name: string, value: number, help?: string, buckets?: number[]): void {
    const histogram = ensure(name, "histogram", help, buckets);
    histogram.sum += value;
    histogram.count += 1;
    for (const [bucket, count] of histogram.buckets.entries()) {
      if (value <= bucket) histogram.buckets.set(bucket, count + 1);
    }
  },

  /** Wrap an async function with a latency histogram + error counter. */
  async timed<T>(name: string, fn: () => Promise<T>): Promise<T> {
    const started = Date.now();
    try {
      const result = await fn();
      metrics.observe(`${name}_duration_seconds`, (Date.now() - started) / 1000);
      metrics.inc(`${name}_success_total`);
      return result;
    } catch (error) {
      metrics.observe(`${name}_duration_seconds`, (Date.now() - started) / 1000);
      metrics.inc(`${name}_error_total`);
      throw error;
    }
  },

  /** Prometheus text exposition format. */
  snapshot(): string {
    const lines: string[] = [];

    for (const metric of registry.values()) {
      if (metric.help) lines.push(`# HELP ${metric.name} ${metric.help}`);
      lines.push(`# TYPE ${metric.name} ${metric.kind}`);

      if (metric.kind === "counter" || metric.kind === "gauge") {
        lines.push(`${metric.name} ${metric.value}`);
      } else {
        let cumulative = 0;
        for (const [bucket, count] of metric.buckets.entries()) {
          cumulative += count;
          lines.push(`${metric.name}_bucket{le="${bucket}"} ${cumulative}`);
        }
        lines.push(`${metric.name}_bucket{le="+Inf"} ${metric.count}`);
        lines.push(`${metric.name}_sum ${metric.sum}`);
        lines.push(`${metric.name}_count ${metric.count}`);
      }

      lines.push("");
    }

    return lines.join("\n");
  },

  /** Reset every metric — useful in tests. */
  reset(): void {
    registry.clear();
  },
};

/** Application-level counter names. Centralised so dashboards can rely on them. */
export const METRIC_NAMES = {
  HTTP_REQUESTS: "http_requests_total",
  HTTP_LATENCY: "http_request_duration_seconds",
  WEBHOOK_RECEIVED: "webhooks_received_total",
  WEBHOOK_FAILED: "webhooks_failed_total",
  AI_REQUESTS: "ai_requests_total",
  AI_ERRORS: "ai_errors_total",
  CHECKOUTS_STARTED: "checkouts_started_total",
  CHECKOUTS_COMPLETED: "checkouts_completed_total",
  PAYOUTS_REQUESTED: "payouts_requested_total",
  PAYOUTS_PAID: "payouts_paid_total",
  JOBS_RUN: "jobs_run_total",
  JOBS_FAILED: "jobs_failed_total",
  OUTBOX_ENQUEUED: "outbox_events_enqueued_total",
  OUTBOX_DELIVERED: "outbox_events_delivered_total",
  OUTBOX_FAILED: "outbox_events_failed_total",
} as const;
