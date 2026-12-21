import { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { parseBody, z } from "@/server/core/validation";
import { deleteStory, editStory } from "@/server/stories/story.service";

export const DELETE = withApi(
  async (req: NextRequest, { auth, params }) => {
    const storyId = (params as Record<string, string>).id;
    await deleteStory(storyId, auth!.userId, auth!.permissions);
    return ok({ deleted: true });
  },
  { auth: true },
);

const editSchema = z.object({
  textOverlay: z.string().max(200).nullish(),
  visibility: z.enum(["PUBLIC", "FOLLOWERS", "PRIVATE"]).optional(),
  textPosX: z.number().optional(),
  textPosY: z.number().optional(),
  textScale: z.number().min(0.25).max(8).optional(),
  textRotation: z.number().optional(),
});

export const PATCH = withApi(
  async (req: NextRequest, { auth, params }) => {
    const storyId = (params as Record<string, string>).id;
    const input = await parseBody(req, editSchema);
    const story = await editStory(storyId, auth!.userId, input);
    return ok({ story });
  },
  { auth: true, rateLimit: { limit: 30, windowSeconds: 60, name: "stories:edit" } },
);
