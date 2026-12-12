import { prisma } from "@/server/database/prisma";
import type { ArticleCard, BookCard } from "./content.service";
import { mapArticleCard, mapBookCard } from "./content.service";
import type { ArticleRecord, BookRecord } from "@/server/content/content.repository";

export interface RecommendationOptions {
  limit?: number;
  excludeIds?: string[];
}

/**
 * Fetch similar articles based on category, tags, and author.
 * Prioritizes: same category > same tags > same author > recent.
 */
export async function getSimilarArticles(
  articleId: string,
  options: RecommendationOptions = {},
): Promise<ArticleCard[]> {
  const { limit = 12, excludeIds = [] } = options;

  const article = await prisma.article.findUnique({
    where: { id: articleId },
    include: {
      tags: { select: { tag: { select: { id: true } } } },
      category: { select: { id: true } },
      author: { select: { id: true } },
    },
  });

  if (!article) return [];

  const tagIds = article.tags.map((t) => t.tag.id);

  // Build a scoring query
  const candidates = await prisma.article.findMany({
    where: {
      id: { notIn: [articleId, ...excludeIds] },
      status: "PUBLISHED",
      access: { in: ["FREE", "PAID", "SUBSCRIBERS"] },
    },
    include: {
      author: { select: { id: true, username: true, name: true, avatarUrl: true } },
      category: { select: { id: true, slug: true, name: true } },
      tags: { select: { tag: { select: { id: true, slug: true, name: true } } } },
    },
    take: limit * 3, // Fetch more to score
    orderBy: { publishedAt: "desc" },
  });

  // Score each candidate
  const scored = candidates.map((candidate) => {
    let score = 0;

    // Same category: +10
    if (candidate.categoryId === article.categoryId) score += 10;

    // Shared tags: +3 per tag
    const candidateTagIds = candidate.tags.map((t) => t.tag.id);
    const sharedTags = tagIds.filter((id) => candidateTagIds.includes(id));
    score += sharedTags.length * 3;

    // Same author: +5
    if (candidate.authorId === article.authorId) score += 5;

    // Recency bonus (max +5 for last 30 days)
    // publishedAt is nullable in the schema; use epoch as fallback for drafts
    const publishedTime = candidate.publishedAt?.getTime() ?? 0;
    const daysSincePublish = Math.floor(
      (Date.now() - publishedTime) / (1000 * 60 * 60 * 24),
    );
    if (daysSincePublish < 30) {
      score += Math.max(0, 5 - Math.floor(daysSincePublish / 6));
    }

    // Popularity bonus (max +3) - use denormalized likeCount field
    score += Math.min(3, Math.floor(candidate.likeCount / 10));

    return { article: candidate, score };
  });

  // Sort by score and take top N
  scored.sort((a, b) => b.score - a.score);
  return scored
    .slice(0, limit)
    .map((s) => mapArticleCard(s.article as unknown as ArticleRecord));
}

/**
 * Fetch similar books based on category, tags, and author.
 * Same scoring logic as articles.
 */
export async function getSimilarBooks(
  bookId: string,
  options: RecommendationOptions = {},
): Promise<BookCard[]> {
  const { limit = 12, excludeIds = [] } = options;

  const book = await prisma.book.findUnique({
    where: { id: bookId },
    include: {
      tags: { select: { tag: { select: { id: true } } } },
      category: { select: { id: true } },
      author: { select: { id: true } },
    },
  });

  if (!book) return [];

  const tagIds = book.tags.map((t) => t.tag.id);

  const candidates = await prisma.book.findMany({
    where: {
      id: { notIn: [bookId, ...excludeIds] },
      status: "PUBLISHED",
      access: { in: ["FREE", "PAID", "SUBSCRIBERS"] },
    },
    include: {
      author: { select: { id: true, username: true, name: true, avatarUrl: true } },
      category: { select: { id: true, slug: true, name: true } },
      tags: { select: { tag: { select: { id: true, slug: true, name: true } } } },
      // Select only ID to calculate length, avoiding heavy content fields
      chapters: { select: { id: true } },
    },
    take: limit * 3,
    orderBy: { publishedAt: "desc" },
  });

  const scored = candidates.map((candidate) => {
    let score = 0;

    if (candidate.categoryId === book.categoryId) score += 10;

    const candidateTagIds = candidate.tags.map((t) => t.tag.id);
    const sharedTags = tagIds.filter((id) => candidateTagIds.includes(id));
    score += sharedTags.length * 3;

    if (candidate.authorId === book.authorId) score += 5;

    // publishedAt is nullable in the schema; use epoch as fallback for drafts
    const publishedTime = candidate.publishedAt?.getTime() ?? 0;
    const daysSincePublish = Math.floor(
      (Date.now() - publishedTime) / (1000 * 60 * 60 * 24),
    );
    if (daysSincePublish < 30) {
      score += Math.max(0, 5 - Math.floor(daysSincePublish / 6));
    }

    // Use denormalized likeCount field
    score += Math.min(3, Math.floor(candidate.likeCount / 10));

    return { book: candidate, score };
  });

  scored.sort((a, b) => b.score - a.score);
  return scored
    .slice(0, limit)
    .map((s) => mapBookCard(s.book as unknown as BookRecord));
}

/**
 * Fetch trending content (most liked in last 7 days).
 */
export async function getTrendingContent(limit = 6) {
  const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);

  const [trendingArticles, trendingBooks] = await Promise.all([
    prisma.article.findMany({
      where: {
        status: "PUBLISHED",
        publishedAt: { gte: sevenDaysAgo },
      },
      include: {
        author: { select: { id: true, username: true, name: true, avatarUrl: true } },
        category: { select: { id: true, slug: true, name: true } },
        tags: { select: { tag: { select: { id: true, slug: true, name: true } } } },
      },
      orderBy: { likeCount: "desc" },
      take: limit,
    }),
    prisma.book.findMany({
      where: {
        status: "PUBLISHED",
        publishedAt: { gte: sevenDaysAgo },
      },
      include: {
        author: { select: { id: true, username: true, name: true, avatarUrl: true } },
        category: { select: { id: true, slug: true, name: true } },
        tags: { select: { tag: { select: { id: true, slug: true, name: true } } } },
        chapters: { select: { id: true } },
      },
      orderBy: { likeCount: "desc" },
      take: limit,
    }),
  ]);

  return {
    articles: trendingArticles.map((a) => mapArticleCard(a as unknown as ArticleRecord)),
    books: trendingBooks.map((b) => mapBookCard(b as unknown as BookRecord)),
  };
}