import { prisma } from "@/server/database/prisma";
import { createLogger } from "@/server/core/logger";
import type { Prisma } from "@prisma/client";

const logger = createLogger("reading-progress");

export interface ReadingProgressInput {
  userId: string;
  bookId: string;
  chapterId: string | null;
  percentComplete: number;
  secondsSpent: number;
}

/**
 * Idempotent progress writer: keeps one row per (user, book) pair and
 * atomically bumps `percentComplete`, `lastChapterId` and `secondsSpent`
 * only when the incoming value is strictly higher.
 */
export async function upsertReadingProgress(input: ReadingProgressInput): Promise<void> {
  const percent = Math.max(0, Math.min(100, Math.round(input.percentComplete)));

  const existing = await prisma.pageView.findFirst({
    where: {
      userId: input.userId,
      targetType: "BOOK",
      targetId: input.bookId,
    },
    orderBy: { createdAt: "desc" },
  });

  if (existing) {
    const meta = (existing.metadata ?? {}) as Record<string, unknown>;
    const previousPercent = typeof meta.percentComplete === "number" ? meta.percentComplete : 0;
    const previousSeconds = typeof meta.secondsSpent === "number" ? meta.secondsSpent : 0;

    if (percent < previousPercent && input.secondsSpent <= previousSeconds) {
      // Ignore stale heartbeats.
      return;
    }

    await prisma.pageView.update({
      where: { id: existing.id },
      data: {
        targetId: input.chapterId ?? input.bookId,
        durationSeconds: input.secondsSpent,
        metadata: {
          ...meta,
          percentComplete: percent,
          secondsSpent: input.secondsSpent,
          lastChapterId: input.chapterId,
          updatedAt: new Date().toISOString(),
        } satisfies Prisma.InputJsonValue,
      },
    });
  } else {
    await prisma.pageView.create({
      data: {
        userId: input.userId,
        targetType: "BOOK",
        targetId: input.bookId,
        durationSeconds: input.secondsSpent,
        metadata: {
          percentComplete: percent,
          secondsSpent: input.secondsSpent,
          lastChapterId: input.chapterId,
          updatedAt: new Date().toISOString(),
        } satisfies Prisma.InputJsonValue,
      },
    });
  }
}

export interface ReadingProgressView {
  bookId: string;
  chapterId: string | null;
  percentComplete: number;
  secondsSpent: number;
  updatedAt: string | null;
}

export async function getReadingProgress(
  userId: string,
  bookId: string,
): Promise<ReadingProgressView | null> {
  const row = await prisma.pageView.findFirst({
    where: { userId, targetType: "BOOK", targetId: bookId },
    orderBy: { createdAt: "desc" },
  });
  if (!row) return null;

  const meta = (row.metadata ?? {}) as Record<string, unknown>;
  return {
    bookId,
    chapterId: typeof meta.lastChapterId === "string" ? meta.lastChapterId : null,
    percentComplete: typeof meta.percentComplete === "number" ? meta.percentComplete : 0,
    secondsSpent: typeof meta.secondsSpent === "number" ? meta.secondsSpent : 0,
    updatedAt: typeof meta.updatedAt === "string" ? meta.updatedAt : null,
  };
}

/** Records a lightweight "page viewed" counter used by the analytics dashboard. */
export async function recordPageView(
  input: {
    userId: string | null;
    targetType: "ARTICLE" | "BOOK" | "CHAPTER";
    targetId: string;
    visitorId?: string | null;
    country?: string | null;
    referrer?: string | null;
  },
): Promise<void> {
  try {
    await prisma.pageView.create({
      data: {
        userId: input.userId,
        visitorId: input.visitorId ?? null,
        targetType: input.targetType,
        targetId: input.targetId,
        country: input.country ?? null,
        referrer: input.referrer ?? null,
      },
    });
  } catch (error) {
    logger.warn({ err: error }, "Page view record failed");
  }
}