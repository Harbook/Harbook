import { createLogger } from "@/server/core/logger";
import { dispatchAll } from "@/server/jobs/job-dispatcher";
import { metrics } from "@/server/observability/metrics";

const logger = createLogger("cron:feed-fanout");

/**
 * Cron-driven drain of the outbox queue.
 *
 * Vercel cron calls this every minute; the dispatcher itself handles every
 * topic (feed fanout, email notifications, checkout follow-ups, …) so one
 * entry point is enough.
 */
export async function runFeedFanout(): Promise<{
  processed: number;
  failed: number;
  exhausted: number;
}> {
  const started = Date.now();
  try {
    const result = await dispatchAll();
    metrics.set(
      "cron_feed_fanout_last_run_ms",
      Date.now() - started,
      "Last feed-fanout cycle duration",
    );
    logger.info(result, "Feed fanout cron completed");
    return result;
  } catch (error) {
    logger.error({ err: error }, "Feed fanout cron crashed");
    throw error;
  }
}
