import { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { ok, created } from "@/server/core/response";
import { parseBody, z } from "@/server/core/validation";
import { createStory, getStoriesTray } from "@/server/stories/story.service";
import { MAX_STICKERS, STICKER_MIN_SCALE, STICKER_MAX_SCALE } from "@/config/story-studio";

// CHANGE (story-studio): the POST body was previously read raw with no
// validation. Now every field (including the new creative ones) is schema-
// checked; preset ids are additionally validated against the catalog in the
// service layer.
const stickerSchema = z.object({
  emoji: z.string().min(1).max(8),
  x: z.number(),
  y: z.number(),
  scale: z.number().min(STICKER_MIN_SCALE).max(STICKER_MAX_SCALE),
  rotation: z.number(),
});

const createSchema = z.object({
  mediaType: z.enum(["IMAGE", "VIDEO"]).default("IMAGE"),
  mediaUrl: z.string().min(1).max(2000),
  backgroundColor: z.string().max(200).nullish(),
  textOverlay: z.string().max(200).nullish(),
  visibility: z.enum(["PUBLIC", "FOLLOWERS", "PRIVATE"]).optional(),
  textPosX: z.number().optional(),
  textPosY: z.number().optional(),
  textScale: z.number().min(0.25).max(8).optional(),
  textRotation: z.number().optional(),
  textColor: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .nullish(),
  textFont: z.string().max(32).nullish(),
  musicTrack: z.string().max(32).nullish(),
  mediaFilter: z.string().max(32).nullish(),
  mediaAnimation: z.string().max(32).nullish(),
  stickers: z.array(stickerSchema).max(MAX_STICKERS).optional(),
});

export const GET = withApi(async (req: NextRequest, { auth }) => {
  if (!auth) return ok({ items: [] });
  const tray = await getStoriesTray(auth.userId);
  return ok({ items: tray });
});

export const POST = withApi(
  async (req: NextRequest, { auth }) => {
    const body = await parseBody(req, createSchema);
    const story = await createStory(auth!.userId, {
      mediaType: body.mediaType,
      mediaUrl: body.mediaUrl,
      backgroundColor: body.backgroundColor,
      textOverlay: body.textOverlay,
      visibility: body.visibility,
      textPosX: body.textPosX,
      textPosY: body.textPosY,
      textScale: body.textScale,
      textRotation: body.textRotation,
      textColor: body.textColor,
      textFont: body.textFont,
      musicTrack: body.musicTrack,
      mediaFilter: body.mediaFilter,
      mediaAnimation: body.mediaAnimation,
      stickers: body.stickers,
    });
    return created(story);
  },
  { auth: true, rateLimit: { limit: 10, windowSeconds: 60, name: "stories:create" } },
);
