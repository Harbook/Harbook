import { prisma } from "@/server/database/prisma";
import { badRequest, forbidden, notFound } from "@/server/core/errors";
import { getPagination, paginatedResult } from "@/server/core/pagination";
import { notifyFollow } from "@/server/notifications/notification.service";
import type { Paginated, PaginationQuery } from "@/types/api.types";

export interface FollowCard {
  id: string;
  userId: string;
  username: string;
  name: string | null;
  avatarUrl: string | null;
  bio: string | null;
  createdAt: string;
}

export async function isFollowing(followerId: string, followingId: string): Promise<boolean> {
  const found = await prisma.follow.findUnique({
    where: { followerId_followingId: { followerId, followingId } },
    select: { id: true },
  });
  return found !== null;
}

export async function follow(
  followerId: string,
  followingId: string,
): Promise<{ created: boolean }> {
  if (followerId === followingId) throw badRequest("You cannot follow yourself");
  const target = await prisma.user.findUnique({
    where: { id: followingId },
    select: { id: true, status: true, username: true, name: true },
  });
  if (!target || target.status !== "ACTIVE") throw notFound("User not found");

  const created = await prisma.follow.upsert({
    where: { followerId_followingId: { followerId, followingId } },
    update: {},
    create: { followerId, followingId },
  });

  if (created.id) {
    await notifyFollow({ username: "", name: null }, followingId).catch(() => undefined);
    // Load follower name lazily to attach to the notification.
    const follower = await prisma.user.findUnique({
      where: { id: followerId },
      select: { username: true, name: true },
    });
    if (follower) {
      await notifyFollow({ username: follower.username, name: follower.name }, followingId);
    }
  }

  return { created: true };
}

export async function unfollow(
  followerId: string,
  followingId: string,
): Promise<{ removed: boolean }> {
  await prisma.follow.deleteMany({
    where: { followerId, followingId },
  });
  return { removed: true };
}

export async function listFollowers(
  userId: string,
  query: PaginationQuery,
): Promise<Paginated<FollowCard>> {
  const { page, pageSize, skip, take } = getPagination(query);
  const [rows, total] = await Promise.all([
    prisma.follow.findMany({
      where: { followingId: userId },
      skip,
      take,
      orderBy: { createdAt: "desc" },
      include: {
        follower: {
          select: {
            id: true,
            username: true,
            name: true,
            avatarUrl: true,
            bio: true,
            createdAt: true,
          },
        },
      },
    }),
    prisma.follow.count({ where: { followingId: userId } }),
  ]);

  return paginatedResult(
    rows.map((r) => ({
      id: r.id,
      userId: r.follower.id,
      username: r.follower.username,
      name: r.follower.name,
      avatarUrl: r.follower.avatarUrl,
      bio: r.follower.bio,
      createdAt: r.createdAt.toISOString(),
    })),
    total,
    page,
    pageSize,
  );
}

export async function listFollowing(
  userId: string,
  query: PaginationQuery,
): Promise<Paginated<FollowCard>> {
  const { page, pageSize, skip, take } = getPagination(query);
  const [rows, total] = await Promise.all([
    prisma.follow.findMany({
      where: { followerId: userId },
      skip,
      take,
      orderBy: { createdAt: "desc" },
      include: {
        following: { select: { id: true, username: true, name: true, avatarUrl: true, bio: true } },
      },
    }),
    prisma.follow.count({ where: { followerId: userId } }),
  ]);

  return paginatedResult(
    rows.map((r) => ({
      id: r.id,
      userId: r.following.id,
      username: r.following.username,
      name: r.following.name,
      avatarUrl: r.following.avatarUrl,
      bio: r.following.bio,
      createdAt: r.createdAt.toISOString(),
    })),
    total,
    page,
    pageSize,
  );
}

/** Throws if the viewer is not allowed to follow (e.g. banned). */
export function assertCanFollow(viewerStatus: string): void {
  if (viewerStatus === "BANNED" || viewerStatus === "SUSPENDED") {
    throw forbidden("Your account cannot follow other users");
  }
}
