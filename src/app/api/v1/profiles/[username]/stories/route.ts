import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { parseParams, z } from "@/server/core/validation";
import { prisma } from "@/server/database/prisma";
import { PostVisibility } from "@prisma/client";

type Params = { username: string };
const paramsSchema = z.object({ username: z.string().min(1).max(30) });

/**
 * GET /api/v1/profiles/:username/stories
 *
 * Returns active (non-expired) stories for a public author profile.
 * Only returns stories if the viewer is the author themselves or follows them.
 * Guest viewers get nothing (stories are followers-only by design).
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

    // Determine visibility
    const isOwn = auth?.userId === author.id;
    let canView = isOwn;

    if (!canView && auth?.userId) {
      const follow = await prisma.follow.findUnique({
        where: {
          followerId_followingId: {
            followerId: auth.userId,
            followingId: author.id,
          },
        },
        select: { id: true },
      });
      canView = follow !== null;
    }

    if (!canView) {
      return ok({ stories: [] });
    }

    // Fetch active stories
    const stories = await prisma.story.findMany({
      where: {
        authorId: author.id,
        expiresAt: { gt: new Date() },
      },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        mediaType: true,
        mediaUrl: true,
        backgroundColor: true,
        textOverlay: true,
        createdAt: true,
        expiresAt: true,
      },
    });

    // If viewer is authenticated, mark which stories they've seen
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
