import { registerAllHandlers } from "@/server/jobs/schedules";
import { drainOutbox } from "@/server/jobs/outbox.service";
import { outboxRepository } from "@/server/jobs/outbox.repository";
import { metrics, METRIC_NAMES } from "@/server/observability/metrics";
import { createLogger } from "@/server/core/logger";

const logger = createLogger("jobs:dispatcher");

export interface DispatchResult {
  processed: number;
  failed: number;
  exhausted: number;
  pruned: number;
}

/**
 * Single entry point for every cron-triggered background job.
 *
 * 1. Register every outbox handler.
 * 2. Drain pending events (feed fanout, email sends, checkout follow-ups…).
 * 3. Prune old delivered/dead rows to keep the table healthy.
 * 4. Record metrics so dashboards see queue depth & failure rate.
 *
 * Runs under the `CRON_SECRET` bearer token via `/api/v1/cron/*` endpoints.
 */
export async function dispatchAll(): Promise<DispatchResult> {
  await registerAllHandlers();

  let processed = 0;
  let failed = 0;
  let exhausted = 0;

  // Drain in batches until the queue is empty or we hit a safety ceiling.
  for (let round = 0; round < 10; round++) {
    const result = await drainOutbox(25);
    processed += result.processed;
    failed += result.failed;
    exhausted += result.exhausted;
    if (result.processed + result.failed + result.exhausted === 0) break;
  }

  const pruned = await outboxRepository.prune();

  metrics.inc(METRIC_NAMES.JOBS_RUN, 1, "Cron dispatcher invocations");
  if (exhausted > 0) {
    metrics.inc(METRIC_NAMES.JOBS_FAILED, exhausted, "Outbox events moved to dead-letter");
  }

  logger.info({ processed, failed, exhausted, pruned }, "Dispatcher cycle finished");

  return { processed, failed, exhausted, pruned };
}
