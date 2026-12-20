import { prisma } from "@/server/database/prisma";
import { createLogger } from "@/server/core/logger";

const logger = createLogger("feed:repository");

/**
 * Low-level data access for feed operations.
 *
 * Keeps the service layer free of raw Prisma queries so ranking, fanout and
 * hybrid composition can evolve independently from the storage shape.
 */
export const feedRepository = {
  async listForViewer(viewerId: string, skip: number, take: number) {
    return prisma.feedItem.findMany({
      where: { recipientId: viewerId },
      skip,
      take,
      orderBy: { score: "desc" },
      include: {
        post: {
          include: {
            author: { select: { id: true, username: true, name: true, avatarUrl: true } },
            article: { select: { id: true, slug: true, title: true } },
            book: { select: { id: true, slug: true, title: true } },
          },
        },
      },
    });
  },

  async countForViewer(viewerId: string) {
    return prisma.feedItem.count({ where: { recipientId: viewerId } });
  },

  /**
   * Bulk insert feed items for a list of recipients.
   * skipDuplicates ensures we never double-fan-out if the cron retries.
   */
  async insertForRecipients(recipients: string[], authorId: string, postId: string) {
    if (recipients.length === 0) return 0;
    const result = await prisma.feedItem.createMany({
      data: recipients.map((recipientId) => ({
        recipientId,
        authorId,
        postId,
        score: Date.now(),
      })),
      skipDuplicates: true,
    });
    logger.debug(
      { postId, inserted: result.count, requested: recipients.length },
      "Feed items inserted",
    );
    return result.count;
  },

  async removeForPost(postId: string) {
    return prisma.feedItem.deleteMany({ where: { postId } });
  },

  async removeForRecipient(recipientId: string, olderThan?: Date) {
    return prisma.feedItem.deleteMany({
      where: {
        recipientId,
        ...(olderThan ? { createdAt: { lt: olderThan } } : {}),
      },
    });
  },
};
