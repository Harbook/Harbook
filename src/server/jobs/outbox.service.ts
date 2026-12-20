import { prisma } from "@/server/database/prisma";
import { outboxRepository, type OutboxEventRow } from "@/server/jobs/outbox.repository";
import { createLogger } from "@/server/core/logger";
import { metrics, METRIC_NAMES } from "@/server/observability/metrics";

const logger = createLogger("jobs:outbox:service");

/** Handler signature every topic consumer must implement. */
export type OutboxHandler<T = unknown> = (event: {
  id: string;
  topic: string;
  payload: T;
  attempts: number;
}) => Promise<void>;

const handlers = new Map<string, OutboxHandler>();

/**
 * Register a handler for a topic. Call this once at process start from a
 * centralised registry (see `jobs/schedules.ts`).
 */
export function registerHandler<T = unknown>(topic: string, handler: OutboxHandler<T>): void {
  handlers.set(topic, handler as OutboxHandler);
}

/** Exponential backoff with full jitter: 1s, 2s, 4s, 8s, 16s ... capped at 15m. */
export function retryDelay(attempt: number): number {
  const base = Math.min(1_000 * Math.pow(2, attempt), 15 * 60_000);
  const jitter = Math.floor(Math.random() * base);
  return jitter;
}

/**
 * Process one claimed event. Routes to the registered handler and updates
 * status accordingly.
 */
async function processOne(event: OutboxEventRow): Promise<void> {
  const handler = handlers.get(event.topic);
  if (!handler) {
    logger.warn({ id: event.id, topic: event.topic }, "No handler registered for outbox topic");
    await outboxRepository.markCompleted(event.id);
    return;
  }

  try {
    await handler({
      id: event.id,
      topic: event.topic,
      payload: event.payload,
      attempts: event.attempts,
    });
    await outboxRepository.markCompleted(event.id);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const delay = retryDelay(event.attempts);
    await outboxRepository.markFailed(event.id, message, delay);
  }
}

/** Drain up to `limit` events from the outbox in a single run. */
export async function drainOutbox(limit = 25): Promise<{
  processed: number;
  failed: number;
  exhausted: number;
}> {
  const events = await outboxRepository.claim(limit);
  let processed = 0;
  let failed = 0;
  let exhausted = 0;

  for (const event of events) {
    const before = await prisma.outboxEvent.findUnique({
      where: { id: event.id },
      select: { attempts: true, maxAttempts: true },
    });

    await processOne(event);

    const after = await prisma.outboxEvent.findUnique({
      where: { id: event.id },
      select: { status: true, attempts: true },
    });

    if (!after) continue;
    if (after.status === "COMPLETED") {
      processed += 1;
    } else if (after.status === "DEAD") {
      exhausted += 1;
      metrics.inc(METRIC_NAMES.JOBS_FAILED, 1, "Outbox events that exhausted retries");
    } else {
      failed += 1;
    }
    if (before) void before;
  }

  return { processed, failed, exhausted };
}
