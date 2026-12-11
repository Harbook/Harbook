import type { NextRequest } from "next/server";
import { prisma } from "@/server/database/prisma";
import { withApi } from "@/server/core/middleware";
import { paginated } from "@/server/core/response";
import { paginationQuerySchema, parseQuery, z } from "@/server/core/validation";
import { getPagination } from "@/server/core/pagination";
import type { PostView } from "@/server/social/post.service";

const querySchema = paginationQuerySchema.extend({
  days: z.coerce.number().int().min(1).max(90).default(7),
});

export const GET = withApi(async (req: NextRequest, { auth }) => {
  const query = parseQuery(req, querySchema);
  const { page, pageSize, skip, take } = getPagination(query);

  const days = query.days ?? 7;
  const since = new Date(Date.now() - days * 86_400_000);

  const where = {
    visibility: "PUBLIC" as const,
    deletedAt: null,
    publishedAt: { gte: since },
  };

  const [rows, total] = await Promise.all([
    prisma.post.findMany({
      where,
      skip,
      take,
      orderBy: [{ likeCount: "desc" }, { commentCount: "desc" }, { publishedAt: "desc" }],
      include: {
        author: { select: { id: true, username: true, name: true, avatarUrl: true } },
        article: { select: { id: true, slug: true, title: true } },
        book: { select: { id: true, slug: true, title: true } },
      },
    }),
    prisma.post.count({ where }),
  ]);

  // Resolve "viewer liked" separately — avoids conditional include type issues
  // and works regardless of which Like relation the schema exposes.
  let likedPostIds = new Set<string>();
  if (auth && rows.length > 0) {
    const postIds = rows.map((r) => r.id);
    const likes = await prisma.like.findMany({
      where: {
        userId: auth.userId,
        targetType: "POST",
        targetId: { in: postIds },
      },
      select: { targetId: true },
    });
    likedPostIds = new Set(likes.map((l) => l.targetId));
  }

  const items: PostView[] = rows.map((row) => ({
    id: row.id,
    body: row.body,
    media: Array.isArray(row.media) ? row.media : [],
    visibility: row.visibility,
    likeCount: row.likeCount,
    commentCount: row.commentCount,
    shareCount: row.shareCount,
    publishedAt: row.publishedAt.toISOString(),
    createdAt: row.createdAt.toISOString(),
    author: row.author,
    article: row.article ?? null,
    book: row.book ?? null,
    viewerLiked: likedPostIds.has(row.id),
  }));

  return paginated(items, {
    page,
    pageSize,
    total,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
    hasNext: page * pageSize < total,
    hasPrev: page > 1,
  });
});
