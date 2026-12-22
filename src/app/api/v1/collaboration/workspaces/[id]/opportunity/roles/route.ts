import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { created } from "@/server/core/response";
import { idParamSchema, parseBody, parseParams } from "@/server/core/validation";
import { createOpportunityRoleSchema } from "@/server/collaboration/collaboration-opportunity.schemas";
import { createOpportunityRole } from "@/server/collaboration/opportunity.service";

type Params = { id: string };

export const POST = withApi<Params>(
  async (req: NextRequest, { auth, params }) => {
    const { id } = parseParams(params, idParamSchema);
    const input = await parseBody(req, createOpportunityRoleSchema);
    return created({ role: await createOpportunityRole(id, auth!.userId, input) });
  },
  { auth: true, rateLimit: { limit: 30, windowSeconds: 60, name: "collab:opportunity-role" } },
);
