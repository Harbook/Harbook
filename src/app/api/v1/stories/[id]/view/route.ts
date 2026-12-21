import { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { markViewed } from "@/server/stories/story.service";

export const POST = withApi(
  async (req: NextRequest, { auth, params }) => {
    const storyId = (params as Record<string, string>).id;
    await markViewed(storyId, auth!.userId);
    return ok({ viewed: true });
  },
  { auth: true },
);
