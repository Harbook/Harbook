import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { idParamSchema, parseBody, parseParams } from "@/server/core/validation";
import { opportunityInteractionSchema } from "@/server/collaboration/collaboration-opportunity.schemas";
import { recordOpportunityInteraction } from "@/server/collaboration/opportunity-discovery.service";

type Params = { id: string };

export const POST = withApi<Params>(
  async (req: NextRequest, { auth, params }) => {
    const { id } = parseParams(params, idParamSchema);
    const { kind } = await parseBody(req, opportunityInteractionSchema);
    return ok(await recordOpportunityInteraction(auth!.userId, id, kind));
  },
  {
    auth: true,
    rateLimit: { limit: 60, windowSeconds: 60, name: "collab:opportunity-interaction" },
  },
);
