import { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { deleteStory } from "@/server/stories/story.service";

export const DELETE = withApi(
  async (req: NextRequest, { auth, params }) => {
    const storyId = (params as Record<string, string>).id;
    await deleteStory(storyId, auth!.userId, auth!.permissions);
    return ok({ deleted: true });
  },
  { auth: true },
);
