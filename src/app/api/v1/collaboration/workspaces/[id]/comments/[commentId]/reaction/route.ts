import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { idParamSchema, parseParams, z } from "@/server/core/validation";
import { toggleReaction } from "@/server/collaboration/discussion.service";

type Params = { id: string; commentId: string };
const paramsSchema = idParamSchema.extend({ commentId: z.string().min(1).max(64) });

export const POST = withApi<Params>(
  async (_req: NextRequest, { auth, params }) => {
    const { id, commentId } = parseParams(params, paramsSchema);
    return ok(await toggleReaction(id, auth!.userId, commentId));
  },
  { auth: true, rateLimit: { limit: 120, windowSeconds: 60, name: "collab:comment-reaction" } },
);
