import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { idParamSchema, parseParams, z } from "@/server/core/validation";
import { mergeMergeRequest } from "@/server/collaboration/merge-request.service";

type Params = { id: string; mrId: string };
const paramsSchema = idParamSchema.extend({ mrId: z.string().min(1).max(64) });

export const POST = withApi<Params>(
  async (_req: NextRequest, { auth, params }) => {
    const { id, mrId } = parseParams(params, paramsSchema);
    return ok(await mergeMergeRequest(id, auth!.userId, mrId));
  },
  {
    auth: true,
    requireVerifiedEmail: true,
    rateLimit: { limit: 20, windowSeconds: 60, name: "collab:mr-merge" },
  },
);
