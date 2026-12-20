import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { created, ok } from "@/server/core/response";
import { idParamSchema, parseBody, parseParams } from "@/server/core/validation";
import { upsertRevenueRuleSchema } from "@/server/collaboration/collaboration-revenue.schemas";
import { listRevenueRules, upsertRevenueRule } from "@/server/collaboration/revenue-share.service";

type Params = { id: string };

export const GET = withApi<Params>(
  async (_req: NextRequest, { auth, params }) => {
    const { id } = parseParams(params, idParamSchema);
    return ok(await listRevenueRules(id, auth!.userId));
  },
  { auth: true },
);

export const POST = withApi<Params>(
  async (req: NextRequest, { auth, params }) => {
    const { id } = parseParams(params, idParamSchema);
    const input = await parseBody(req, upsertRevenueRuleSchema);
    return created({ rule: await upsertRevenueRule(id, auth!.userId, input) });
  },
  {
    auth: true,
    requireVerifiedEmail: true,
    rateLimit: { limit: 30, windowSeconds: 60, name: "collab:revenue-rule" },
  },
);
