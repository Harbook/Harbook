import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { created, ok } from "@/server/core/response";
import { idParamSchema, parseBody, parseParams, z } from "@/server/core/validation";
import { assignApplicationReviewerSchema } from "@/server/collaboration/collaboration-application-review.schemas";
import {
  assignApplicationReviewer,
  listApplicationReviewers,
  listEligibleReviewers,
} from "@/server/collaboration/application-review.service";

type Params = { id: string; applicationId: string };
const paramsSchema = idParamSchema.extend({ applicationId: z.string().min(1).max(64) });

export const GET = withApi<Params>(
  async (_req: NextRequest, { auth, params }) => {
    const { id, applicationId } = parseParams(params, paramsSchema);
    const [reviewers, eligible] = await Promise.all([
      listApplicationReviewers(id, auth!.userId, applicationId),
      listEligibleReviewers(id, auth!.userId),
    ]);
    return ok({ reviewers, eligible });
  },
  { auth: true },
);

export const POST = withApi<Params>(
  async (req: NextRequest, { auth, params }) => {
    const { id, applicationId } = parseParams(params, paramsSchema);
    const { userId } = await parseBody(req, assignApplicationReviewerSchema);
    return created({
      reviewer: await assignApplicationReviewer(id, auth!.userId, applicationId, userId),
    });
  },
  { auth: true, rateLimit: { limit: 30, windowSeconds: 60, name: "collab:application-reviewer" } },
);
