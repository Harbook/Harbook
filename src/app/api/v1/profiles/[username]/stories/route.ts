import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { parseParams, z } from "@/server/core/validation";
import { prisma } from "@/server/database/prisma";

type Params = { username: string };
const paramsSchema = z.object({ username: z.string().min(1).max(30) });

/**
 * GET /api/v1/profiles/:username/stories
 *
 * Returns active (non-expired) stories for a public author profile.
 *
 * Visibility rules:
 * - The author always sees their own stories (all visibilities).
 * - A follower sees PUBLIC and FOLLOWERS stories.
 * - A non-follower (authenticated) sees PUBLIC stories only.
 * - A guest (unauthenticated) sees PUBLIC stories only.
 */
export const GET = withApi<Params>(
  async (req: NextRequest, { auth, params }) => {
    const { username } = parseParams(params, paramsSchema);

    // Find the author
    const author = await prisma.user.findUnique({
      where: { username },
      select: { id: true, username: true, name: true, avatarUrl: true },
    });

    if (!author || author.id.startsWith("deleted_")) {
      return ok({ stories: [] });
    }

    // Determine relationship between viewer and author
    const isOwn = auth?.userId === author.id;
    let isFollowing = false;

    if (!isOwn && auth?.userId) {
      const follow = await prisma.follow.findUnique({
        where: {
          followerId_followingId: {
            followerId: auth.userId,
            followingId: author.id,
          },
        },
        select: { id: true },
      });
      isFollowing = follow !== null;
    }

    // Build the visibility filter based on the relationship
    // - Own profile: no filter (all visibilities)
    // - Follower: PUBLIC + FOLLOWERS
    // - Non-follower / guest: PUBLIC only
    const visibilityFilter = isOwn
      ? {}
      : isFollowing
        ? { visibility: { in: ["PUBLIC", "FOLLOWERS"] as Array<"PUBLIC" | "FOLLOWERS"> } }
        : { visibility: "PUBLIC" as const };

    // Fetch active stories that the viewer is allowed to see
    const stories = await prisma.story.findMany({
      where: {
        authorId: author.id,
        expiresAt: { gt: new Date() },
        ...visibilityFilter,
      },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        mediaType: true,
        mediaUrl: true,
        backgroundColor: true,
        textOverlay: true,
        textPosX: true,
        textPosY: true,
        textScale: true,
        textRotation: true,
        textColor: true,
        textFont: true,
        musicTrack: true,
        mediaFilter: true,
        mediaAnimation: true,
        stickers: true,
        visibility: true,
        createdAt: true,
        expiresAt: true,
      },
    });

    // If the viewer is authenticated, mark which stories they have already seen
    let viewedIds = new Set<string>();
    if (auth?.userId && stories.length > 0) {
      const views = await prisma.storyView.findMany({
        where: {
          storyId: { in: stories.map((s) => s.id) },
          viewerId: auth.userId,
        },
        select: { storyId: true },
      });
      viewedIds = new Set(views.map((v) => v.storyId));
    }

    const result = stories.map((story) => ({
      ...story,
      createdAt: story.createdAt.toISOString(),
      expiresAt: story.expiresAt.toISOString(),
      viewed: viewedIds.has(story.id),
      author: {
        id: author.id,
        username: author.username,
        name: author.name,
        avatarUrl: author.avatarUrl,
      },
    }));

    return ok({ stories: result });
  },
  { auth: false },
);
