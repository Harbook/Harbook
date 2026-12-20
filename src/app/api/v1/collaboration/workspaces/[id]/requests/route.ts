import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { created, ok } from "@/server/core/response";
import { idParamSchema, parseBody, parseParams } from "@/server/core/validation";
import { joinRequestSchema } from "@/server/collaboration/collaboration.schemas";
import { listJoinRequests, requestToJoin } from "@/server/collaboration/membership.service";

type Params = { id: string };

export const GET = withApi<Params>(
  async (_req: NextRequest, { auth, params }) => {
    const { id } = parseParams(params, idParamSchema);
    return ok({ requests: await listJoinRequests(id, auth!.userId) });
  },
  { auth: true },
);

export const POST = withApi<Params>(
  async (req: NextRequest, { auth, params }) => {
    const { id } = parseParams(params, idParamSchema);
    const input = await parseBody(req, joinRequestSchema);
    return created({ request: await requestToJoin(id, auth!.userId, input.message) });
  },
  { auth: true, rateLimit: { limit: 5, windowSeconds: 60, name: "collab:join-request" } },
);
