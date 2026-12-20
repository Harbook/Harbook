import { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { getStoriesByAuthor } from "@/server/stories/story.service";

export const GET = withApi(async (req: NextRequest, { auth, params }) => {
  const username = (params as Record<string, string>).username;
  const stories = await getStoriesByAuthor(username, auth?.userId ?? null);
  return ok(stories);
});
