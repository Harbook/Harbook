import { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { ok, created } from "@/server/core/response";
import { createStory, getStoriesTray } from "@/server/stories/story.service";

export const GET = withApi(async (req: NextRequest, { auth }) => {
  if (!auth) return ok({ items: [] });
  const tray = await getStoriesTray(auth.userId);
  return ok({ items: tray });
});

export const POST = withApi(
  async (req: NextRequest, { auth }) => {
    const body = await req.json();
    const story = await createStory(auth!.userId, {
      mediaType: body.mediaType ?? "IMAGE",
      mediaUrl: body.mediaUrl,
      backgroundColor: body.backgroundColor,
      textOverlay: body.textOverlay,
      visibility: body.visibility,
      textPosX: typeof body.textPosX === "number" ? body.textPosX : undefined,
      textPosY: typeof body.textPosY === "number" ? body.textPosY : undefined,
      textScale: typeof body.textScale === "number" ? body.textScale : undefined,
      textRotation: typeof body.textRotation === "number" ? body.textRotation : undefined,
    });
    return created(story);
  },
  { auth: true },
);
