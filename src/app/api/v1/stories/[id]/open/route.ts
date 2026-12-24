import { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { notFound, forbidden } from "@/server/core/errors";
import { prisma } from "@/server/database/prisma";

/**
 * GET /api/v1/stories/:id/open
 *
 * Returns the requested story plus sibling stories by the same author,
 * shaped exactly as the story viewer expects. Used by the URL-driven
 * viewer modal at /stories/:id.
 */
export const GET = withApi<{ id: string }>(
  async (req: NextRequest, { auth, params }) => {
    const storyId = params.id;

    const story = await prisma.story.findUnique({
      where: { id: storyId },
      include: {
        author: { select: { id: true, username: true, name: true, avatarUrl: true } },
      },
    });

    if (!story || story.expiresAt <= new Date()) {
      throw notFound("Story expired or not found");
    }

    const isOwn = auth?.userId === story.authorId;
    let isFollowing = false;
    if (!isOwn && auth?.userId) {
      const follow = await prisma.follow.findUnique({
        where: {
          followerId_followingId: {
            followerId: auth.userId,
            followingId: story.authorId,
          },
        },
        select: { id: true },
      });
      isFollowing = follow !== null;
    }

    // Visibility check on the requested story
    const canView =
      isOwn ||
      story.visibility === "PUBLIC" ||
      (story.visibility === "FOLLOWERS" && isFollowing);

    if (!canView) throw forbidden();

    // Sibling stories by the same author, with the same visibility rules
    const visibilityFilter = isOwn
      ? {}
      : isFollowing
        ? { visibility: { in: ["PUBLIC", "FOLLOWERS"] as Array<"PUBLIC" | "FOLLOWERS"> } }
        : { visibility: "PUBLIC" as const };

    const siblings = await prisma.story.findMany({
      where: {
        authorId: story.authorId,
        expiresAt: { gt: new Date() },
        ...visibilityFilter,
      },
      orderBy: { createdAt: "asc" },
    });

    // viewed flags
    const viewedRows = auth?.userId
      ? await prisma.storyView.findMany({
          where: {
            viewerId: auth.userId,
            storyId: { in: siblings.map((s) => s.id) },
          },
          select: { storyId: true },
        })
      : [];
    const viewedSet = new Set(viewedRows.map((r) => r.storyId));

    const toDto = (s: typeof siblings[number]) => ({
      id: s.id,
      mediaType: s.mediaType,
      mediaUrl: s.mediaUrl,
      backgroundColor: s.backgroundColor,
      textOverlay: s.textOverlay,
      visibility: s.visibility,
      textPosX: s.textPosX,
      textPosY: s.textPosY,
      textScale: s.textScale,
      textRotation: s.textRotation,
      textColor: s.textColor,
      textFont: s.textFont,
      musicTrack: s.musicTrack,
      mediaFilter: s.mediaFilter,
      mediaAnimation: s.mediaAnimation,
      stickers: Array.isArray(s.stickers) ? s.stickers : [],
      createdAt: s.createdAt.toISOString(),
      expiresAt: s.expiresAt.toISOString(),
      viewed: viewedSet.has(s.id),
    });

    const index = siblings.findIndex((s) => s.id === storyId);

    return ok({
      story: toDto(story),
      author: story.author,
      siblings: siblings.map(toDto),
      index: index >= 0 ? index : 0,
    });
  },
  { auth: false },
);