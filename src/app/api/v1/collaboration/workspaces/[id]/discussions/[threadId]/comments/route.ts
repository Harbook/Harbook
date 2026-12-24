import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { created } from "@/server/core/response";
import { idParamSchema, parseBody, parseParams, z } from "@/server/core/validation";
import { replySchema } from "@/server/collaboration/collaboration-discussion.schemas";
import { replyToThread } from "@/server/collaboration/discussion.service";

type Params = { id: string; threadId: string };
const paramsSchema = idParamSchema.extend({ threadId: z.string().min(1).max(64) });

export const POST = withApi<Params>(
  async (req: NextRequest, { auth, params }) => {
    const { id, threadId } = parseParams(params, paramsSchema);
    const { body } = await parseBody(req, replySchema);
    return created({ comment: await replyToThread(id, auth!.userId, threadId, body) });
  },
  {
    auth: true,
    requireVerifiedEmail: true,
    rateLimit: { limit: 60, windowSeconds: 60, name: "collab:discussion-reply" },
  },
);
