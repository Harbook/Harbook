import { prisma } from "@/server/database/prisma";
import { badRequest, forbidden, notFound } from "@/server/core/errors";
import { createLogger } from "@/server/core/logger";
import { startConversation } from "@/server/messaging/conversation.service";
import { messagingRepository } from "@/server/messaging/messaging.repository";
import { createNotification } from "@/server/notifications/notification.service";
import {
  isStoryFontId, isStoryFilterId, isStoryAnimationId, isStoryMusicId,
  isHexColor, sanitizeStickers,
  type StorySticker,
} from "@/config/story-studio";

const logger = createLogger("stories");
const STORY_DURATION_MS = 24 * 60 * 60 * 1000; // 24 hours
const MAX_STORIES_PER_USER = 10;

export interface StoryView {
  id: string;
  authorId: string;
  author: { id: string; username: string; name: string | null; avatarUrl: string | null };
  mediaType: string;
  mediaUrl: string;
  backgroundColor: string | null;
  textOverlay: string | null;
  visibility?: string;
  textPosX: number;
  textPosY: number;
  textScale: number;
  textRotation: number;
  // CHANGE (story-studio): creative fields.
  textColor: string | null;
  textFont: string | null;
  musicTrack: string | null;
  mediaFilter: string | null;
  mediaAnimation: string | null;
  stickers: StorySticker[];
  createdAt: string;
  expiresAt: string;
  viewed: boolean;
}
export interface StoryAuthorGroup {
  author: { id: string; username: string; name: string | null; avatarUrl: string | null };
  stories: StoryView[];
  hasUnviewed: boolean;
}

export async function createStory(
  authorId: string,
  input: {
    mediaType: "IMAGE" | "VIDEO";
    mediaUrl: string;
    backgroundColor?: string | null;
    textOverlay?: string | null;
    visibility?: "PUBLIC" | "FOLLOWERS" | "PRIVATE";
    textPosX?: number;
    textPosY?: number;
    textScale?: number;
    textRotation?: number;
    // CHANGE (story-studio)
    textColor?: string | null;
    textFont?: string | null;
    musicTrack?: string | null;
    mediaFilter?: string | null;
    mediaAnimation?: string | null;
    stickers?: unknown;
  },
): Promise<StoryView> {
  if (!input.mediaUrl.trim()) {
    throw badRequest("Media URL is required", { field: "mediaUrl" });
  }

  // CHANGE (story-studio): validate presets against the shared catalog so a
  // crafted request can never store an id the viewer cannot render.
  if (input.textFont && !isStoryFontId(input.textFont)) {
    throw badRequest("Unknown text font preset", { field: "textFont" });
  }
  if (input.textColor && !isHexColor(input.textColor)) {
    throw badRequest("Text color must be a #RRGGBB hex value", { field: "textColor" });
  }
  if (input.musicTrack && !isStoryMusicId(input.musicTrack)) {
    throw badRequest("Unknown music track", { field: "musicTrack" });
  }
  if (input.mediaFilter && !isStoryFilterId(input.mediaFilter)) {
    throw badRequest("Unknown filter preset", { field: "mediaFilter" });
  }
  if (input.mediaAnimation && !isStoryAnimationId(input.mediaAnimation)) {
    throw badRequest("Unknown animation preset", { field: "mediaAnimation" });
  }
  const stickers = sanitizeStickers(input.stickers);

  const activeCount = await prisma.story.count({
    where: { authorId, expiresAt: { gt: new Date() } },
  });
  if (activeCount >= MAX_STORIES_PER_USER) {
    throw badRequest(`You can have at most ${MAX_STORIES_PER_USER} active stories`);
  }

  const now = new Date();
  const expiresAt = new Date(now.getTime() + STORY_DURATION_MS);

  const story = await prisma.story.create({
    data: {
      authorId,
      mediaType: input.mediaType,
      mediaUrl: input.mediaUrl.trim(),
      backgroundColor: input.backgroundColor?.trim() || null,
      textOverlay: input.textOverlay?.trim() || null,
      visibility: input.visibility ?? "FOLLOWERS",
      textPosX: typeof input.textPosX === "number" ? input.textPosX : 50,
      textPosY: typeof input.textPosY === "number" ? input.textPosY : 50,
      textScale:
        typeof input.textScale === "number"
          ? Math.min(8, Math.max(0.25, input.textScale))
          : 1,
      textRotation: typeof input.textRotation === "number" ? input.textRotation : 0,
      textColor: input.textColor ?? null,
      textFont: input.textFont ?? null,
      musicTrack: input.musicTrack ?? null,
      mediaFilter: input.mediaFilter ?? null,
      mediaAnimation: input.mediaAnimation ?? null,
      stickers: stickers as never,
      expiresAt,
    },
    include: {
      author: { select: { id: true, username: true, name: true, avatarUrl: true } },
    },
  });

  logger.info({ storyId: story.id, authorId, visibility: story.visibility }, "Story created");
  return mapStory(story, false);
}

export async function deleteStory(storyId: string, viewerId: string, permissions: string[]): Promise<void> {
  const story = await prisma.story.findUnique({
    where: { id: storyId },
    select: { id: true, authorId: true },
  });

  if (!story) throw notFound("Story not found");
  if (story.authorId !== viewerId && !permissions.includes("admin:content")) {
    throw forbidden();
  }

  await prisma.story.delete({ where: { id: storyId } });
  logger.info({ storyId, actor: viewerId }, "Story deleted");
}

/**
 * Returns stories from followed authors + own stories.
 * Groups them by author for the tray display.
 */
export async function getStoriesTray(viewerId: string): Promise<StoryAuthorGroup[]> {
  const followingRows = await prisma.follow.findMany({
    where: { followerId: viewerId },
    select: { followingId: true },
  });
  const followingIds = followingRows.map((r) => r.followingId);
  const followingSet = new Set(followingIds);

  const stories = await prisma.story.findMany({
    where: {
      expiresAt: { gt: new Date() },
      OR: [
        { authorId: viewerId },
        {
          authorId: { in: followingIds },
          visibility: { in: ["PUBLIC", "FOLLOWERS"] },
        },
        { visibility: "PUBLIC" },
      ],
    },
    orderBy: { createdAt: "asc" },
    include: {
      author: { select: { id: true, username: true, name: true, avatarUrl: true } },
    },
  });

  if (stories.length === 0) return [];

  const viewedRows = await prisma.storyView.findMany({
    where: { viewerId, storyId: { in: stories.map((s) => s.id) } },
    select: { storyId: true },
  });
  const viewedSet = new Set(viewedRows.map((r) => r.storyId));

  const grouped = new Map<
    string,
    { author: StoryAuthorGroup["author"]; stories: StoryView[]; hasUnviewed: boolean }
  >();

  for (const story of stories) {
    const key = story.authorId;
    if (!grouped.has(key)) {
      grouped.set(key, { author: story.author, stories: [], hasUnviewed: false });
    }
    const group = grouped.get(key)!;
    const viewed = viewedSet.has(story.id);
    group.stories.push(mapStory(story, viewed));
    if (!viewed) group.hasUnviewed = true;
  }

  return Array.from(grouped.values()).sort((a, b) => {
    const aOwn = a.author.id === viewerId ? 0 : 1;
    const bOwn = b.author.id === viewerId ? 0 : 1;
    if (aOwn !== bOwn) return aOwn - bOwn;

    const aFollowed = followingSet.has(a.author.id) ? 0 : 1;
    const bFollowed = followingSet.has(b.author.id) ? 0 : 1;
    if (aFollowed !== bFollowed) return aFollowed - bFollowed;

    return 0;
  });
}

/**
 * Returns stories of a specific author (for opening their story ring).
 */
export async function getStoriesByAuthor(
  authorUsername: string,
  viewerId: string | null,
): Promise<StoryView[]> {
  const author = await prisma.user.findUnique({
    where: { username: authorUsername },
    select: { id: true },
  });
  if (!author) throw notFound("Author not found");

  // Visibility: own stories always visible; others only if following or public
  // For now, stories are visible to followers + self (same as FOLLOWERS posts)
  if (viewerId !== author.id) {
    const follows = viewerId
      ? await prisma.follow.findUnique({
          where: { followerId_followingId: { followerId: viewerId, followingId: author.id } },
          select: { id: true },
        })
      : null;
    if (!follows) throw notFound("No stories available");
  }

  const stories = await prisma.story.findMany({
    where: { authorId: author.id, expiresAt: { gt: new Date() } },
    orderBy: { createdAt: "asc" },
    include: {
      author: { select: { id: true, username: true, name: true, avatarUrl: true } },
    },
  });

  const viewedSet = viewerId
    ? new Set(
        (
          await prisma.storyView.findMany({
            where: { viewerId, storyId: { in: stories.map((s) => s.id) } },
            select: { storyId: true },
          })
        ).map((r) => r.storyId),
      )
    : new Set<string>();

  return stories.map((s) => mapStory(s, viewedSet.has(s.id)));
}

export async function markViewed(storyId: string, viewerId: string): Promise<void> {
  const story = await prisma.story.findUnique({
    where: { id: storyId },
    select: { id: true, expiresAt: true },
  });
  if (!story || story.expiresAt <= new Date()) return;

  await prisma.storyView.upsert({
    where: { storyId_viewerId: { storyId, viewerId } },
    update: { viewCount: { increment: 1 }, viewedAt: new Date() },
    create: { storyId, viewerId, viewCount: 1 },
  });
}

export async function reactToStory(
  storyId: string,
  userId: string,
  emoji: string,
): Promise<void> {
  const story = await prisma.story.findUnique({
    where: { id: storyId },
    select: { id: true, authorId: true, expiresAt: true },
  });
  if (!story || story.expiresAt <= new Date()) throw notFound("Story expired");

  await prisma.storyReaction.upsert({
    where: { storyId_userId: { storyId, userId } },
    update: { emoji },
    create: { storyId, userId, emoji },
  });

  // Notify the story owner (skip self-reactions)
  if (story.authorId !== userId) {
    const actor = await prisma.user.findUnique({
      where: { id: userId },
      select: { username: true, name: true },
    });
    if (actor) {
      await createNotification({
        userId: story.authorId,
        type: "story_reaction",
        title: `${actor.name ?? actor.username} reacted ${emoji} to your story`,
        body: null,
        data: { storyId, emoji, actorUsername: actor.username },
      }).catch((error) =>
        logger.warn({ err: error }, "Story reaction notification failed"),
      );
    }
  }
}

/** Who viewed a story — visible only to the story author. */
export async function getStoryViewers(
  storyId: string,
  authorId: string,
): Promise<Array<{ id: string; username: string; name: string | null; avatarUrl: string | null; viewedAt: string }>> {
  const story = await prisma.story.findUnique({
    where: { id: storyId },
    select: { authorId: true },
  });
  if (!story) throw notFound("Story not found");
  if (story.authorId !== authorId) throw forbidden();

  const rows = await prisma.storyView.findMany({
    where: { storyId },
    orderBy: { viewedAt: "desc" },
    include: {
      viewer: { select: { id: true, username: true, name: true, avatarUrl: true } },
    },
  });

  return rows.map((r) => ({
    ...r.viewer,
    viewedAt: r.viewedAt.toISOString(),
  }));
}


export interface StoryOwnerStats {
  totalViews: number;
  uniqueViewers: number;
  totalReactions: number;
  reactionBreakdown: Array<{ emoji: string; count: number }>;
  viewers: Array<{
    id: string;
    username: string;
    name: string | null;
    avatarUrl: string | null;
    viewCount: number;
    lastViewedAt: string;
    reaction: string | null;
  }>;
}

export async function getStoryOwnerStats(
  storyId: string,
  authorId: string,
): Promise<StoryOwnerStats> {
  const story = await prisma.story.findUnique({
    where: { id: storyId },
    select: { authorId: true },
  });
  if (!story) throw notFound("Story not found");
  if (story.authorId !== authorId) throw forbidden();

  const [views, reactions] = await Promise.all([
    prisma.storyView.findMany({
      where: { storyId },
      orderBy: { viewedAt: "desc" },
      include: {
        viewer: { select: { id: true, username: true, name: true, avatarUrl: true } },
      },
    }),
    prisma.storyReaction.findMany({
      where: { storyId },
      select: { userId: true, emoji: true },
    }),
  ]);

  const reactionByUser = new Map(reactions.map((r) => [r.userId, r.emoji]));
  const breakdown = new Map<string, number>();
  for (const r of reactions) {
    breakdown.set(r.emoji, (breakdown.get(r.emoji) ?? 0) + 1);
  }

  return {
    totalViews: views.reduce((sum, v) => sum + v.viewCount, 0),
    uniqueViewers: views.length,
    totalReactions: reactions.length,
    reactionBreakdown: Array.from(breakdown.entries())
      .map(([emoji, count]) => ({ emoji, count }))
      .sort((a, b) => b.count - a.count),
    viewers: views.map((v) => ({
      id: v.viewer.id,
      username: v.viewer.username,
      name: v.viewer.name,
      avatarUrl: v.viewer.avatarUrl,
      viewCount: v.viewCount,
      lastViewedAt: v.viewedAt.toISOString(),
      reaction: reactionByUser.get(v.viewer.id) ?? null,
    })),
  };
}

export async function editStory(
  storyId: string,
  authorId: string,
  input: {
    textOverlay?: string | null;
    visibility?: "PUBLIC" | "FOLLOWERS" | "PRIVATE";
    textPosX?: number;
    textPosY?: number;
    textScale?: number;
    textRotation?: number;

    // CHANGE (story-studio): creative fields
    textColor?: string | null;
    textFont?: string | null;
    musicTrack?: string | null;
    mediaFilter?: string | null;
    mediaAnimation?: string | null;
    stickers?: unknown;
  },
): Promise<StoryView> {
  const story = await prisma.story.findUnique({
    where: { id: storyId },
    select: { id: true, authorId: true, expiresAt: true },
  });

  if (!story) throw notFound("Story not found");
  if (story.authorId !== authorId) throw forbidden();
  if (story.expiresAt <= new Date()) {
    throw badRequest("Story has expired");
  }

  // CHANGE (story-studio): validate creative fields
  if (input.textFont && !isStoryFontId(input.textFont)) {
    throw badRequest("Unknown text font preset", { field: "textFont" });
  }

  if (input.textColor && !isHexColor(input.textColor)) {
    throw badRequest("Text color must be a #RRGGBB hex value", {
      field: "textColor",
    });
  }

  if (input.musicTrack && !isStoryMusicId(input.musicTrack)) {
    throw badRequest("Unknown music track", { field: "musicTrack" });
  }

  if (input.mediaFilter && !isStoryFilterId(input.mediaFilter)) {
    throw badRequest("Unknown filter preset", { field: "mediaFilter" });
  }

  if (input.mediaAnimation && !isStoryAnimationId(input.mediaAnimation)) {
    throw badRequest("Unknown animation preset", {
      field: "mediaAnimation",
    });
  }

  const updated = await prisma.story.update({
    where: { id: storyId },
    data: {
      ...(input.textOverlay !== undefined && {
        textOverlay: input.textOverlay?.trim() || null,
      }),

      ...(input.visibility !== undefined && {
        visibility: input.visibility,
      }),

      ...(input.textPosX !== undefined && {
        textPosX: input.textPosX,
      }),

      ...(input.textPosY !== undefined && {
        textPosY: input.textPosY,
      }),

      ...(input.textScale !== undefined && {
        textScale: Math.min(8, Math.max(0.25, input.textScale)),
      }),

      ...(input.textRotation !== undefined && {
        textRotation: input.textRotation,
      }),

      // CHANGE (story-studio): creative fields
      ...(input.textColor !== undefined && {
        textColor: input.textColor,
      }),

      ...(input.textFont !== undefined && {
        textFont: input.textFont,
      }),

      ...(input.musicTrack !== undefined && {
        musicTrack: input.musicTrack,
      }),

      ...(input.mediaFilter !== undefined && {
        mediaFilter: input.mediaFilter,
      }),

      ...(input.mediaAnimation !== undefined && {
        mediaAnimation: input.mediaAnimation,
      }),

      ...(input.stickers !== undefined && {
        stickers: sanitizeStickers(input.stickers) as never,
      }),
    },
    include: {
      author: {
        select: {
          id: true,
          username: true,
          name: true,
          avatarUrl: true,
        },
      },
    },
  });

  logger.info({ storyId, authorId }, "Story edited");

  return mapStory(updated, false);
}

/**
 * Reply to a story from inside the story viewer.
 *
 * - Verifies the story is active and the replier can see it.
 * - Finds or creates a direct conversation between the replier and the author.
 * - Sends a message with a `story_reply` attachment so the receiver sees the
 *   story context (thumbnail + text overlay) inside the conversation.
 * - Notifies the author.
 */
export async function replyToStory(
  storyId: string,
  replierId: string,
  body: string,
): Promise<{ conversationId: string; messageId: string }> {
  const trimmed = body.trim();
  if (!trimmed) throw badRequest("Reply cannot be empty", { field: "body" });
  if (trimmed.length > 1000) {
    throw badRequest("Reply is too long (max 1000 characters)", { field: "body" });
  }

  const story = await prisma.story.findUnique({
    where: { id: storyId },
    include: {
      author: { select: { id: true, username: true, name: true, avatarUrl: true } },
    },
  });
  if (!story || story.expiresAt <= new Date()) {
    throw notFound("Story expired or not found");
  }
  if (story.authorId === replierId) {
    throw badRequest("Cannot reply to your own story");
  }

  // Verify the replier is allowed to view this story
  const isFollowing = await prisma.follow.findUnique({
    where: { followerId_followingId: { followerId: replierId, followingId: story.authorId } },
    select: { id: true },
  });
  const canView =
    story.visibility === "PUBLIC" ||
    (story.visibility === "FOLLOWERS" && isFollowing !== null);
  if (!canView) throw forbidden("You cannot reply to this story");

  // Get or create the direct conversation
  const conversation = await startConversation(replierId, { recipientId: story.authorId });

  // Story context as an attachment so the receiver can see what was replied to
  const attachment = {
    type: "story_reply",
    storyId: story.id,
    storyMediaType: story.mediaType,
    storyMediaUrl: story.mediaUrl,
    storyBackgroundColor: story.backgroundColor,
    storyTextOverlay: story.textOverlay,
    storyCreatedAt: story.createdAt.toISOString(),
    storyAuthorUsername: story.author.username,
    storyAuthorName: story.author.name,
    storyAuthorAvatarUrl: story.author.avatarUrl,
  };

  const message = await messagingRepository.createMessage(
    conversation.id,
    replierId,
    trimmed,
    [attachment],
  );
  await messagingRepository.touchConversation(conversation.id);
  await messagingRepository.markRead(conversation.id, replierId);

  // Notify the author
  const replier = await prisma.user.findUnique({
    where: { id: replierId },
    select: { username: true, name: true },
  });
  if (replier) {
    await createNotification({
      userId: story.authorId,
      type: "story_reply",
      title: `${replier.name ?? replier.username} replied to your story`,
      body: trimmed.slice(0, 140),
      data: {
        kind: "story_reply",
        conversationId: conversation.id,
        storyId: story.id,
        senderUsername: replier.username,
      },
    }).catch((error) =>
      logger.warn({ err: error }, "Story reply notification failed"),
    );
  }

  logger.info(
    { storyId, replierId, conversationId: conversation.id },
    "Story reply sent",
  );
  return { conversationId: conversation.id, messageId: message.id };
}


/** Admin/job: purge expired stories. */
export async function purgeExpiredStories(): Promise<number> {
  const result = await prisma.story.deleteMany({
    where: { expiresAt: { lte: new Date() } },
  });
  if (result.count > 0) {
    logger.info({ purged: result.count }, "Expired stories purged");
  }
  return result.count;
}

function mapStory(
  row: {
    id: string;
    authorId: string;
    mediaType: string;
    mediaUrl: string;
    backgroundColor: string | null;
    textOverlay: string | null;
    visibility?: string;
    textPosX: number;
    textPosY: number;
    textScale: number;
    textRotation: number;
    textColor?: string | null;
    textFont?: string | null;
    musicTrack?: string | null;
    mediaFilter?: string | null;
    mediaAnimation?: string | null;
    stickers?: unknown;
    createdAt: Date;
    expiresAt: Date;
    author: { id: string; username: string; name: string | null; avatarUrl: string | null };
  },
  viewed: boolean,
): StoryView {
  return {
    id: row.id,
    authorId: row.authorId,
    author: row.author,
    mediaType: row.mediaType,
    mediaUrl: row.mediaUrl,
    backgroundColor: row.backgroundColor,
    textOverlay: row.textOverlay,
    visibility: row.visibility ?? "FOLLOWERS",
    textPosX: row.textPosX,
    textPosY: row.textPosY,
    textScale: row.textScale,
    textRotation: row.textRotation,
    textColor: row.textColor ?? null,
    textFont: row.textFont ?? null,
    musicTrack: row.musicTrack ?? null,
    mediaFilter: row.mediaFilter ?? null,
    mediaAnimation: row.mediaAnimation ?? null,
    stickers: sanitizeStickers(row.stickers),
    createdAt: row.createdAt.toISOString(),
    expiresAt: row.expiresAt.toISOString(),
    viewed,
  };
}