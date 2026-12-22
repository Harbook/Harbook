import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { idParamSchema, parseBody, parseParams, z } from "@/server/core/validation";
import { submitApplicationReviewSchema } from "@/server/collaboration/collaboration-application-review.schemas";
import { reviewApplication } from "@/server/collaboration/application-review.service";

type Params = { id: string; applicationId: string };
const paramsSchema = idParamSchema.extend({ applicationId: z.string().min(1).max(64) });

export const POST = withApi<Params>(
  async (req: NextRequest, { auth, params }) => {
    const { id, applicationId } = parseParams(params, paramsSchema);
    const input = await parseBody(req, submitApplicationReviewSchema);
    return ok({ review: await reviewApplication(id, auth!.userId, applicationId, input) });
  },
  { auth: true, rateLimit: { limit: 60, windowSeconds: 60, name: "collab:application-review" } },
);
