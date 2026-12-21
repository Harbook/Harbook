import { purgeExpiredStories } from "@/server/stories/story.service";
import { registerHandler } from "@/server/jobs/outbox.service";
import { outboxRepository } from "@/server/jobs/outbox.repository";
import { createLogger } from "@/server/core/logger";

const logger = createLogger("jobs:story-cleanup");
const TOPIC = "stories.cleanup";

/**
 * Cron-driven cleanup: purge stories past their 24h expiry.
 * Called from the dispatcher alongside other scheduled jobs.
 */
export async function runStoryCleanup(): Promise<void> {
  const purged = await purgeExpiredStories();
  logger.info({ purged }, "Story cleanup completed");
}

registerHandler(TOPIC, async () => {
  await runStoryCleanup();
});

export async function enqueueStoryCleanup(): Promise<void> {
  await outboxRepository.enqueue(prisma, {
    topic: TOPIC,
    payload: {},
    idempotencyKey: `story-cleanup-${Date.now()}`,
  });
}

// Need prisma import for the enqueue helper
import { prisma } from "@/server/database/prisma";
