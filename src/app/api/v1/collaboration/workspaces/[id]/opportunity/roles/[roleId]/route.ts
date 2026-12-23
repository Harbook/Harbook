import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { idParamSchema, parseBody, parseParams, z } from "@/server/core/validation";
import { updateOpportunityRoleSchema } from "@/server/collaboration/collaboration-opportunity.schemas";
import {
  deleteOpportunityRole,
  updateOpportunityRole,
} from "@/server/collaboration/opportunity.service";

type Params = { id: string; roleId: string };
const paramsSchema = idParamSchema.extend({ roleId: z.string().min(1).max(64) });

export const PATCH = withApi<Params>(
  async (req: NextRequest, { auth, params }) => {
    const { id, roleId } = parseParams(params, paramsSchema);
    const input = await parseBody(req, updateOpportunityRoleSchema);
    return ok({ role: await updateOpportunityRole(id, auth!.userId, roleId, input) });
  },
  { auth: true },
);

export const DELETE = withApi<Params>(
  async (_req: NextRequest, { auth, params }) => {
    const { id, roleId } = parseParams(params, paramsSchema);
    return ok(await deleteOpportunityRole(id, auth!.userId, roleId));
  },
  { auth: true },
);
