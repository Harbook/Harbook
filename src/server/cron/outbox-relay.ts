import { createLogger } from "@/server/core/logger";
import { dispatchAll } from "@/server/jobs/job-dispatcher";

const logger = createLogger("cron:outbox-relay");

/**
 * Second alias for the dispatcher. Having multiple cron paths ensures the
 * queue drains even when one endpoint cold-starts slowly.
 */
export async function runOutboxRelay(): Promise<{
  processed: number;
  failed: number;
  exhausted: number;
}> {
  try {
    const result = await dispatchAll();
    logger.info(result, "Outbox relay completed");
    return result;
  } catch (error) {
    logger.error({ err: error }, "Outbox relay crashed");
    throw error;
  }
}
