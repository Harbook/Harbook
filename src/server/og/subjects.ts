// No structural changes needed here — the queries are already lean.
// The performance gain comes from:
// 1. image-loader.ts caching (avoids re-fetching Cloudinary on every render)
// 2. Parallel Promise.all in each opengraph-image.tsx
// 3. No unnecessary joins or nested queries

import { PostVisibility } from "@prisma/client";
import { prisma } from "@/server/database/prisma";
import type { OgStat } from "@/server/og/card";

/** Normalized, public-only data used by the Open Graph routes. */
export interface OgSubject {
  kind: "Article" | "Book" | "Post";
  title: string;
  authorUsername: string;
  imageUrl: string | null;
  stats: OgStat[];
  path: string;
}

export async function ogArticle(slug: string): Promise<OgSubject | null> {
  const row = await prisma.article.findUnique({
    where: { slug },
    select: {
      slug: true,
      title: true,
      status: true,
      coverImageUrl: true,
      wordCount: true,
      likeCount: true,
      viewCount: true,
      author: { select: { username: true } },
    },
  });
  if (!row || row.status !== "PUBLISHED") return null;
  return {
    kind: "Article",
    title: row.title,
    authorUsername: row.author.username,
    imageUrl: row.coverImageUrl,
    stats: [
      { label: "Words", value: row.wordCount },
      { label: "Likes", value: row.likeCount },
      { label: "Views", value: row.viewCount },
    ],
    path: `/articles/${row.slug}`,
  };
}

export async function ogBook(slug: string): Promise<OgSubject | null> {
  const row = await prisma.book.findUnique({
    where: { slug },
    select: {
      slug: true,
      title: true,
      status: true,
      coverImageUrl: true,
      likeCount: true,
      viewCount: true,
      author: { select: { username: true } },
      _count: { select: { chapters: { where: { status: "PUBLISHED" } } } },
    },
  });
  if (!row || row.status !== "PUBLISHED") return null;
  return {
    kind: "Book",
    title: row.title,
    authorUsername: row.author.username,
    imageUrl: row.coverImageUrl,
    stats: [
      { label: "Chapters", value: row._count.chapters },
      { label: "Likes", value: row.likeCount },
      { label: "Views", value: row.viewCount },
    ],
    path: `/books/${row.slug}`,
  };
}

export async function ogPost(id: string): Promise<OgSubject | null> {
  const row = await prisma.post.findUnique({
    where: { id },
    select: {
      id: true,
      body: true,
      visibility: true,
      deletedAt: true,
      likeCount: true,
      commentCount: true,
      shareCount: true,
      author: { select: { username: true, avatarUrl: true } },
    },
  });
  if (!row || row.deletedAt || row.visibility !== PostVisibility.PUBLIC) return null;
  return {
    kind: "Post",
    title: row.body.slice(0, 120),
    authorUsername: row.author.username,
    imageUrl: row.author.avatarUrl,
    stats: [
      { label: "Likes", value: row.likeCount },
      { label: "Comments", value: row.commentCount },
      { label: "Shares", value: row.shareCount },
    ],
    path: `/posts/${row.id}`,
  };
}
