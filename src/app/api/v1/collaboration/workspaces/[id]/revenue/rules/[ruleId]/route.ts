import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { idParamSchema, parseParams, z } from "@/server/core/validation";
import { deleteRevenueRule } from "@/server/collaboration/revenue-share.service";

type Params = { id: string; ruleId: string };
const paramsSchema = idParamSchema.extend({ ruleId: z.string().min(1).max(64) });

export const DELETE = withApi<Params>(
  async (_req: NextRequest, { auth, params }) => {
    const { id, ruleId } = parseParams(params, paramsSchema);
    return ok(await deleteRevenueRule(id, auth!.userId, ruleId));
  },
  { auth: true },
);
