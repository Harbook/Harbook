import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { idParamSchema, parseBody, parseParams, z } from "@/server/core/validation";
import { voidContributionSchema } from "@/server/collaboration/collaboration-attribution.schemas";
import { voidContribution } from "@/server/collaboration/contribution.service";

type Params = { id: string; recordId: string };
const paramsSchema = idParamSchema.extend({ recordId: z.string().min(1).max(64) });

export const DELETE = withApi<Params>(
  async (req: NextRequest, { auth, params }) => {
    const { id, recordId } = parseParams(params, paramsSchema);
    const { reason } = await parseBody(req, voidContributionSchema);
    return ok(await voidContribution(id, auth!.userId, recordId, reason));
  },
  { auth: true, rateLimit: { limit: 30, windowSeconds: 60, name: "collab:contribution-void" } },
);
