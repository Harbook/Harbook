import { prisma } from "@/server/database/prisma";
import { badRequest, notFound } from "@/server/core/errors";
import { createNotification } from "@/server/notifications/notification.service";
import { createLogger } from "@/server/core/logger";
import { isPrivateCommentTarget } from "@/config/collaboration";

const logger = createLogger("like-service");

/** Targets that carry a denormalised likeCount column. */
export type LikeTarget = "ARTICLE" | "BOOK" | "POST" | "COMMENT";

const TARGETS: LikeTarget[] = ["ARTICLE", "BOOK", "POST", "COMMENT"];

function assertTarget(value: string): LikeTarget {
  if (!TARGETS.includes(value as LikeTarget)) {
    throw badRequest("Unsupported like target", { field: "targetType" });
  }
  return value as LikeTarget;
}

async function resolveOwner(
  targetType: LikeTarget,
  targetId: string,
): Promise<{ ownerId: string; slug?: string; title?: string } | null> {
  switch (targetType) {
    case "ARTICLE": {
      const row = await prisma.article.findUnique({
        where: { id: targetId },
        select: { authorId: true, slug: true, title: true, status: true },
      });
      return row ? { ownerId: row.authorId, slug: row.slug, title: row.title } : null;
    }
    case "BOOK": {
      const row = await prisma.book.findUnique({
        where: { id: targetId },
        select: { authorId: true, slug: true, title: true },
      });
      return row ? { ownerId: row.authorId, slug: row.slug, title: row.title } : null;
    }
    case "POST": {
      const row = await prisma.post.findUnique({
        where: { id: targetId },
        select: { authorId: true, deletedAt: true },
      });
      return row && !row.deletedAt ? { ownerId: row.authorId } : null;
    }
    case "COMMENT": {
      const row = await prisma.comment.findUnique({
        where: { id: targetId },
        select: { authorId: true, status: true, targetType: true },
      });
      // Private workspace discussions must not be likeable from the public API.
      if (!row || row.status !== "VISIBLE") return null;
      if (isPrivateCommentTarget(String(row.targetType))) return null;
      return { ownerId: row.authorId };
    }
  }
}

async function adjustCounter(
  targetType: LikeTarget,
  targetId: string,
  delta: 1 | -1,
): Promise<void> {
  const data = { likeCount: delta === 1 ? { increment: 1 } : { decrement: 1 } };
  switch (targetType) {
    case "ARTICLE":
      await prisma.article.update({ where: { id: targetId }, data });
      break;
    case "BOOK":
      await prisma.book.update({ where: { id: targetId }, data });
      break;
    case "POST":
      await prisma.post.update({ where: { id: targetId }, data });
      break;
    case "COMMENT":
      await prisma.comment.update({ where: { id: targetId }, data });
      break;
  }
}

export async function isLiked(
  userId: string,
  targetType: LikeTarget,
  targetId: string,
): Promise<boolean> {
  const row = await prisma.like.findUnique({
    where: { userId_targetType_targetId: { userId, targetType, targetId } },
    select: { id: true },
  });
  return row !== null;
}

export async function like(
  userId: string,
  rawTargetType: string,
  targetId: string,
): Promise<{ liked: true; created: boolean }> {
  const targetType = assertTarget(rawTargetType);
  const target = await resolveOwner(targetType, targetId);
  if (!target) throw notFound("Target not found");

  const existing = await prisma.like.findUnique({
    where: { userId_targetType_targetId: { userId, targetType, targetId } },
    select: { id: true },
  });
  if (existing) return { liked: true, created: false };

  await prisma.like.create({ data: { userId, targetType, targetId } });
  await adjustCounter(targetType, targetId, 1);

  if (target.ownerId !== userId) {
    const actor = await prisma.user.findUnique({
      where: { id: userId },
      select: { username: true, name: true },
    });
    if (actor) {
      await createNotification({
        userId: target.ownerId,
        type: "like",
        title: `${actor.name ?? actor.username} liked your ${targetType.toLowerCase()}`,
        body: target.title ?? null,
        data: {
          contentType:
            targetType === "BOOK" ? "BOOK" : targetType === "ARTICLE" ? "ARTICLE" : targetType,
          contentSlug: target.slug ?? null,
          targetId,
          targetType,
          actorUsername: actor.username,
        },
      }).catch((error) => logger.warn({ err: error }, "Like notification failed"));
    }
  }

  return { liked: true, created: true };
}

export async function unlike(
  userId: string,
  rawTargetType: string,
  targetId: string,
): Promise<{ liked: false; removed: boolean }> {
  const targetType = assertTarget(rawTargetType);
  const result = await prisma.like.deleteMany({ where: { userId, targetType, targetId } });
  if (result.count > 0) {
    await adjustCounter(targetType, targetId, -1);
    return { liked: false, removed: true };
  }
  return { liked: false, removed: false };
}

export async function likeStatus(
  userId: string | null,
  rawTargetType: string,
  targetId: string,
): Promise<{ liked: boolean; likeCount: number }> {
  const targetType = assertTarget(rawTargetType);

  const row =
    targetType === "ARTICLE"
      ? await prisma.article.findUnique({ where: { id: targetId }, select: { likeCount: true } })
      : targetType === "BOOK"
        ? await prisma.book.findUnique({ where: { id: targetId }, select: { likeCount: true } })
        : targetType === "POST"
          ? await prisma.post.findUnique({ where: { id: targetId }, select: { likeCount: true } })
          : await prisma.comment.findUnique({
              where: { id: targetId },
              select: { likeCount: true },
            });

  if (!row) throw notFound("Target not found");

  const liked = userId ? await isLiked(userId, targetType, targetId) : false;
  return { liked, likeCount: row.likeCount };
}
