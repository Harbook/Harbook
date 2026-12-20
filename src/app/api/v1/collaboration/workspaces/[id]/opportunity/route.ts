import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { idParamSchema, parseBody, parseParams } from "@/server/core/validation";
import {
  opportunityStatusSchema,
  upsertOpportunitySchema,
} from "@/server/collaboration/collaboration-opportunity.schemas";
import {
  getWorkspaceOpportunity,
  setOpportunityStatus,
  upsertOpportunity,
} from "@/server/collaboration/opportunity.service";

type Params = { id: string };

export const GET = withApi<Params>(
  async (_req: NextRequest, { auth, params }) => {
    const { id } = parseParams(params, idParamSchema);
    return ok(await getWorkspaceOpportunity(id, auth!.userId));
  },
  { auth: true },
);

export const PUT = withApi<Params>(
  async (req: NextRequest, { auth, params }) => {
    const { id } = parseParams(params, idParamSchema);
    const input = await parseBody(req, upsertOpportunitySchema);
    return ok({ opportunity: await upsertOpportunity(id, auth!.userId, input) });
  },
  {
    auth: true,
    requireVerifiedEmail: true,
    rateLimit: { limit: 30, windowSeconds: 60, name: "collab:opportunity" },
  },
);

export const PATCH = withApi<Params>(
  async (req: NextRequest, { auth, params }) => {
    const { id } = parseParams(params, idParamSchema);
    const input = await parseBody(req, opportunityStatusSchema);
    return ok(await setOpportunityStatus(id, auth!.userId, input));
  },
  { auth: true },
);
