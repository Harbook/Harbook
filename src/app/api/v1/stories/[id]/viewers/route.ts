import { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { getStoryOwnerStats } from "@/server/stories/story.service";

export const GET = withApi(
  async (_req: NextRequest, { auth, params }) => {
    const storyId = (params as Record<string, string>).id;
    const stats = await getStoryOwnerStats(storyId, auth!.userId);
    return ok(stats);
  },
  { auth: true },
);
