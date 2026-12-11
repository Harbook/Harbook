import type { NextRequest } from "next/server";
import { prisma } from "@/server/database/prisma";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { idParamSchema, parseParams } from "@/server/core/validation";
import { forbidden, notFound } from "@/server/core/errors";
import { hasPermission } from "@/config/permissions";

type Params = { id: string };

export const GET = withApi<Params>(
  async (req: NextRequest, { auth, params }) => {
    const { id } = parseParams(params, idParamSchema);
    const user = await prisma.user.findUnique({
      where: { id },
      select: {
        id: true,
        username: true,
        name: true,
        avatarUrl: true,
        bio: true,
        status: true,
        createdAt: true,
        role: { select: { key: true } },
        _count: {
          select: {
            articles: { where: { status: "PUBLISHED" } },
            books: { where: { status: "PUBLISHED" } },
            followers: true,
            following: true,
          },
        },
      },
    });
    if (!user) throw notFound("User not found");

    const isAdmin = hasPermission(auth?.permissions ?? [], "admin:users");
    const isSelf = auth?.userId === user.id;

    if (!isAdmin && !isSelf && user.status !== "ACTIVE") {
      throw forbidden();
    }

    const isFollowing = auth?.userId
      ? (await prisma.follow.findUnique({
          where: { followerId_followingId: { followerId: auth.userId, followingId: user.id } },
          select: { id: true },
        })) !== null
      : false;

    return ok({
      profile: {
        id: user.id,
        username: user.username,
        name: user.name,
        avatarUrl: user.avatarUrl,
        bio: user.bio,
        memberSince: user.createdAt.toISOString(),
        stats: {
          articles: user._count.articles,
          books: user._count.books,
          followers: user._count.followers,
          following: user._count.following,
        },
        isFollowing,
      },
    });
  },
  { auth: false },
);
