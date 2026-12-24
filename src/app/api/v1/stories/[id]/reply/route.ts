import { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { parseBody, parseParams, z } from "@/server/core/validation";
import { replyToStory } from "@/server/stories/story.service";

type Params = { id: string };
const paramsSchema = z.object({ id: z.string().min(1).max(64) });
const bodySchema = z.object({ body: z.string().trim().min(1).max(1000) });

/**
 * POST /api/v1/stories/:id/reply
 *
 * Send a reply to a story. Creates or reuses the direct conversation
 * between the replier and the story author, then posts a message with
 * a `story_reply` attachment so the receiver sees what was replied to.
 */
export const POST = withApi<Params>(
  async (req: NextRequest, { auth, params }) => {
    const { id } = parseParams(params, paramsSchema);
    const { body } = await parseBody(req, bodySchema);
    const result = await replyToStory(id, auth!.userId, body);
    return ok(result);
  },
  {
    auth: true,
    permissions: ["messaging:use"],
    requireVerifiedEmail: true,
    rateLimit: { limit: 30, windowSeconds: 60, name: "stories:reply" },
  },
);
