import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { idParamSchema, parseParams, z } from "@/server/core/validation";
import { acceptApplication } from "@/server/collaboration/application-review.service";

type Params = { id: string; applicationId: string };
const paramsSchema = idParamSchema.extend({ applicationId: z.string().min(1).max(64) });

export const POST = withApi<Params>(
  async (_req: NextRequest, { auth, params }) => {
    const { id, applicationId } = parseParams(params, paramsSchema);
    return ok(await acceptApplication(id, auth!.userId, applicationId));
  },
  {
    auth: true,
    requireVerifiedEmail: true,
    rateLimit: { limit: 20, windowSeconds: 60, name: "collab:application-accept" },
  },
);
