import { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { getStoryViewers } from "@/server/stories/story.service";

export const GET = withApi(
  async (req: NextRequest, { auth, params }) => {
    const storyId = (params as Record<string, string>).id;
    const viewers = await getStoryViewers(storyId, auth!.userId);
    return ok(viewers);
  },
  { auth: true },
);
