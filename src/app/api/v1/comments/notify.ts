import { prisma } from "@/server/database/prisma";
import { createNotification } from "@/server/notifications/notification.service";

/**
 * Sends a "comment" notification to the content author (or parent comment author
 * for nested replies). Skips self-notifications.
 */
export async function notifyComment(
  commenterId: string,
  targetType: "ARTICLE" | "BOOK" | "CHAPTER" | "POST",
  targetId: string,
  parentId: string | null,
): Promise<void> {
  const commenter = await prisma.user.findUnique({
    where: { id: commenterId },
    select: { username: true, name: true },
  });
  if (!commenter) return;

  let recipientId: string | null = null;
  let contentSlug: string | null = null;
  let contentTitle: string | null = null;
  const notifyType: "ARTICLE" | "BOOK" | "POST" = targetType === "CHAPTER" ? "BOOK" : targetType;

  if (parentId) {
    const parent = await prisma.comment.findUnique({
      where: { id: parentId },
      select: { authorId: true },
    });
    recipientId = parent?.authorId ?? null;
  } else if (targetType === "ARTICLE") {
    const article = await prisma.article.findUnique({
      where: { id: targetId },
      select: { authorId: true, slug: true, title: true },
    });
    recipientId = article?.authorId ?? null;
    contentSlug = article?.slug ?? null;
    contentTitle = article?.title ?? null;
  } else if (targetType === "BOOK") {
    const book = await prisma.book.findUnique({
      where: { id: targetId },
      select: { authorId: true, slug: true, title: true },
    });
    recipientId = book?.authorId ?? null;
    contentSlug = book?.slug ?? null;
    contentTitle = book?.title ?? null;
  } else if (targetType === "CHAPTER") {
    const chapter = await prisma.chapter.findUnique({
      where: { id: targetId },
      select: { book: { select: { authorId: true, slug: true, title: true } } },
    });
    recipientId = chapter?.book.authorId ?? null;
    contentSlug = chapter?.book.slug ?? null;
    contentTitle = chapter?.book.title ?? null;
  } else if (targetType === "POST") {
    const post = await prisma.post.findUnique({
      where: { id: targetId },
      select: { authorId: true },
    });
    recipientId = post?.authorId ?? null;
  }

  if (!recipientId || recipientId === commenterId) return;

  await createNotification({
    userId: recipientId,
    type: "comment",
    title: `${commenter.name ?? commenter.username} commented on your ${targetType.toLowerCase()}`,
    body: contentTitle ?? null,
    data: {
      contentType: notifyType,
      contentSlug,
      commenterUsername: commenter.username,
      commenterName: commenter.name,
      targetId,
      targetType,
    },
  });
}
