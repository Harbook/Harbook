import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { idParamSchema, parseBody, parseParams, z } from "@/server/core/validation";
import { reviewJoinRequestSchema } from "@/server/collaboration/collaboration.schemas";
import { reviewJoinRequest } from "@/server/collaboration/membership.service";

type Params = { id: string; requestId: string };
const paramsSchema = idParamSchema.extend({ requestId: z.string().min(1).max(64) });

export const POST = withApi<Params>(
  async (req: NextRequest, { auth, params }) => {
    const { id, requestId } = parseParams(params, paramsSchema);
    const input = await parseBody(req, reviewJoinRequestSchema);
    return ok({
      request: await reviewJoinRequest(id, auth!.userId, requestId, input.action, input.role),
    });
  },
  { auth: true, rateLimit: { limit: 30, windowSeconds: 60, name: "collab:join-review" } },
);
