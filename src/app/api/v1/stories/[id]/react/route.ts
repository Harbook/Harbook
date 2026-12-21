import { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { reactToStory } from "@/server/stories/story.service";

export const POST = withApi(
  async (req: NextRequest, { auth, params }) => {
    const storyId = (params as Record<string, string>).id;
    const body = await req.json();
    await reactToStory(storyId, auth!.userId, body.emoji ?? "❤️");
    return ok({ reacted: true });
  },
  { auth: true },
);
