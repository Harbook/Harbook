import { prisma } from "@/server/database/prisma";
import { createLogger } from "@/server/core/logger";
import { FANOUT_FOLLOWER_LIMIT } from "@/config/constants";
import { outboxRepository } from "@/server/jobs/outbox.repository";
import { registerHandler, type OutboxHandler } from "@/server/jobs/outbox.service";
import { metrics, METRIC_NAMES } from "@/server/observability/metrics";

const logger = createLogger("feed:fanout");

const TOPIC = "feed.fanout";

interface FanoutPayload {
  postId: string;
  authorId: string;
  visibility: "PUBLIC" | "FOLLOWERS" | "PRIVATE";
  publishedAt: string;
}

/**
 * Enqueues a fanout job for a newly created post.
 *
 * - PUBLIC posts: fan out to every follower.
 * - FOLLOWERS posts: fan out to followers only.
 * - PRIVATE posts: never fanned out (author-only view).
 * - Celebrities (follower count >= FANOUT_FOLLOWER_LIMIT): enqueued for
 *   hybrid pull-based feed instead of full fanout.
 */
export async function enqueueFanout(
  postId: string,
  tx: Parameters<typeof outboxRepository.enqueue>[0] = prisma,
): Promise<void> {
  const post = await prisma.post.findUnique({
    where: { id: postId },
    select: { id: true, authorId: true, visibility: true, publishedAt: true, deletedAt: true },
  });
  if (!post || post.deletedAt) return;
  if (post.visibility === "PRIVATE") return;

  const payload: FanoutPayload = {
    postId: post.id,
    authorId: post.authorId,
    visibility: post.visibility as FanoutPayload["visibility"],
    publishedAt: post.publishedAt.toISOString(),
  };

  await outboxRepository.enqueue(tx as never, {
    topic: TOPIC,
    payload,
    idempotencyKey: `fanout-${post.id}`,
  });
}

/**
 * Outbox handler: materialises the post into every follower's feed inbox.
 * Uses chunked writes to keep transaction size bounded for celebrity posts.
 */
export const fanoutHandler: OutboxHandler<FanoutPayload> = async (event) => {
  const { postId, authorId, visibility } = event.payload;

  const post = await prisma.post.findUnique({
    where: { id: postId },
    select: { id: true, deletedAt: true },
  });
  if (!post || post.deletedAt) return;

  const followers = await prisma.follow.findMany({
    where: { followingId: authorId },
    select: { followerId: true },
  });

  const recipientIds = followers
    .map((follow) => follow.followerId)
    .slice(0, visibility === "PUBLIC" ? undefined : FANOUT_FOLLOWER_LIMIT);

  if (recipientIds.length === 0) return;

  // Skip recipients who already have this post in their feed (idempotency).
  const existing = await prisma.feedItem.findMany({
    where: { postId, recipientId: { in: recipientIds } },
    select: { recipientId: true },
  });
  const existingSet = new Set(existing.map((row) => row.recipientId));
  const missing = recipientIds.filter((id) => !existingSet.has(id));

  if (missing.length === 0) return;

  const CHUNK = 200;
  for (let offset = 0; offset < missing.length; offset += CHUNK) {
    const slice = missing.slice(offset, offset + CHUNK);
    await prisma.feedItem.createMany({
      data: slice.map((recipientId) => ({
        recipientId,
        authorId,
        postId,
        score: Date.now(),
      })),
      skipDuplicates: true,
    });
  }

  metrics.inc(METRIC_NAMES.JOBS_RUN, 1, "Feed fanout jobs processed");
  logger.info({ postId, authorId, recipients: missing.length }, "Feed fanout completed");
};

// Handler is wired through jobs/schedules.ts; kept here for discoverability.
registerHandler(TOPIC, fanoutHandler);
