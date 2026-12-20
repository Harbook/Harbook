import type { Metadata } from "next";
import { prisma } from "@/server/database/prisma";
import { BookReader } from "./book-reader";

/**
 * Server-side metadata generation for book pages.
 * This runs on the server and provides SEO-friendly titles and descriptions.
 */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;

  const book = await prisma.book.findUnique({
    where: { slug },
    select: {
      title: true,
      description: true,
      coverImageUrl: true,
      status: true,
      author: { select: { username: true, name: true } },
    },
  });

  if (!book || book.status !== "PUBLISHED") {
    return { title: "Book" };
  }

  const authorDisplay = book.author.name ?? `@${book.author.username}`;
  const description =
    book.description ??
    `${book.title} by ${authorDisplay} on Harbook`;

  return {
    title: `${book.title} — ${authorDisplay}`,
    description,
    alternates: { canonical: `/books/${slug}` },
    openGraph: {
      title: book.title,
      description,
      type: "book",
      images: book.coverImageUrl ? [book.coverImageUrl] : undefined,
    },
    twitter: {
      card: "summary_large_image",
      title: book.title,
      description,
    },
  };
}

/**
 * Server component that fetches initial book data and passes it to the client reader.
 * This enables server-side rendering for better performance and SEO.
 */
export default async function BookPage({
  params,
}: {
  params: Promise<{ locale: string; slug: string }>;
}) {
  const { slug } = await params;

  // Fetch initial book data on the server for faster first paint
  const initialBook = await prisma.book.findUnique({
    where: { slug, status: "PUBLISHED" },
    select: {
      id: true,
      slug: true,
      title: true,
      subtitle: true,
      description: true,
      coverImageUrl: true,
      access: true,
      priceCents: true,
      currencyCode: true,
      wordCount: true,
      viewCount: true,
      ratingAvg: true,
      ratingCount: true,
      language: true,
      author: {
        select: {
          id: true,
          username: true,
          name: true,
          avatarUrl: true,
        },
      },
      category: {
        select: {
          id: true,
          slug: true,
          name: true,
        },
      },
    },
  });

  return <BookReader slug={slug} initialBook={initialBook ?? undefined} />;
}