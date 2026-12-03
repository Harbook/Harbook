import { prisma } from "@/server/database/prisma";
import { createLogger } from "@/server/core/logger";

const logger = createLogger("search:indexing");

/**
 * Denormalised search index helpers.
 *
 * Postgres full-text search (to_tsvector / ts_rank) is fast enough for our
 * scale and avoids running a separate search engine. These helpers keep the
 * `searchVector` column in sync with the source content so search results stay
 * accurate even after edits.
 */

/** Rebuilds the search vector for an article (called after every edit). */
export async function reindexArticle(articleId: string): Promise<void> {
  const article = await prisma.article.findUnique({
    where: { id: articleId },
    select: {
      id: true,
      title: true,
      excerpt: true,
      contentText: true,
      tags: { include: { tag: { select: { name: true } } } },
      author: { select: { username: true, name: true } },
    },
  });
  if (!article) return;

  const tagText = article.tags.map((t) => t.tag.name).join(" ");
  const authorText = [article.author.name, article.author.username].filter(Boolean).join(" ");
  const blob = [article.title, article.excerpt, article.contentText, tagText, authorText]
    .filter(Boolean)
    .join(" ");

  await prisma.$executeRawUnsafe(
    `UPDATE "Article" SET "searchVector" = to_tsvector('simple', $1) WHERE id = $2`,
    blob,
    articleId,
  );

  logger.debug({ articleId }, "Article reindexed");
}

export async function reindexBook(bookId: string): Promise<void> {
  const book = await prisma.book.findUnique({
    where: { id: bookId },
    select: {
      id: true,
      title: true,
      subtitle: true,
      description: true,
      tags: { include: { tag: { select: { name: true } } } },
      author: { select: { username: true, name: true } },
      chapters: { select: { title: true, contentText: true } },
    },
  });
  if (!book) return;

  const tagText = book.tags.map((t) => t.tag.name).join(" ");
  const authorText = [book.author.name, book.author.username].filter(Boolean).join(" ");
  const chapterText = book.chapters.map((c) => `${c.title} ${c.contentText}`).join(" ");
  const blob = [book.title, book.subtitle, book.description, tagText, authorText, chapterText]
    .filter(Boolean)
    .join(" ");

  await prisma.$executeRawUnsafe(
    `UPDATE "Book" SET "searchVector" = to_tsvector('simple', $1) WHERE id = $2`,
    blob,
    bookId,
  );

  logger.debug({ bookId }, "Book reindexed");
}

export async function reindexAuthor(userId: string): Promise<void> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, username: true, name: true, bio: true },
  });
  if (!user) return;

  const blob = [user.username, user.name, user.bio].filter(Boolean).join(" ");

  await prisma.$executeRawUnsafe(
    `UPDATE "User" SET "searchVector" = to_tsvector('simple', $1) WHERE id = $2`,
    blob,
    userId,
  );

  logger.debug({ userId }, "Author reindexed");
}

/** Full reindex — runs from a maintenance script, not in the hot path. */
export async function reindexAll(): Promise<{ articles: number; books: number; authors: number }> {
  const articles = await prisma.article.findMany({ select: { id: true } });
  const books = await prisma.book.findMany({ select: { id: true } });
  const authors = await prisma.user.findMany({ select: { id: true } });

  for (const article of articles) await reindexArticle(article.id);
  for (const book of books) await reindexBook(book.id);
  for (const author of authors) await reindexAuthor(author.id);

  logger.info(
    { articles: articles.length, books: books.length, authors: authors.length },
    "Full reindex complete",
  );
  return { articles: articles.length, books: books.length, authors: authors.length };
}
