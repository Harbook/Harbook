import { prisma } from "@/server/database/prisma";

export interface PublicationSuccessPayload {
  id: string;
  type: "ARTICLE" | "BOOK";
  title: string;
  slug: string;
  coverImageUrl: string | null;
  wordCount: number;
  publishedAt: string;
  access: string;
  priceCents: number;
  currencyCode: string;
  authorUsername: string;
}

/**
 * Lightweight lookup used by the post-publish success page. Returns null
 * when the publication is missing, archived, or doesn't belong to the viewer.
 */
export async function getPublicationSuccessPayload(
  type: "ARTICLE" | "BOOK",
  slug: string,
  viewerId: string,
): Promise<PublicationSuccessPayload | null> {
  if (type === "ARTICLE") {
    const article = await prisma.article.findUnique({
      where: { slug },
      include: { author: { select: { username: true } } },
    });
    if (!article || article.authorId !== viewerId) return null;
    if (article.status !== "PUBLISHED") return null;
    return {
      id: article.id,
      type: "ARTICLE",
      title: article.title,
      slug: article.slug,
      coverImageUrl: article.coverImageUrl,
      wordCount: article.wordCount,
      publishedAt: article.publishedAt!.toISOString(),
      access: article.access,
      priceCents: article.priceCents,
      currencyCode: article.currencyCode,
      authorUsername: article.author.username,
    };
  }

  const book = await prisma.book.findUnique({
    where: { slug },
    include: { author: { select: { username: true } } },
  });
  if (!book || book.authorId !== viewerId) return null;
  if (book.status !== "PUBLISHED") return null;
  return {
    id: book.id,
    type: "BOOK",
    title: book.title,
    slug: book.slug,
    coverImageUrl: book.coverImageUrl,
    wordCount: book.wordCount,
    publishedAt: book.publishedAt!.toISOString(),
    access: book.access,
    priceCents: book.priceCents,
    currencyCode: book.currencyCode,
    authorUsername: book.author.username,
  };
}
