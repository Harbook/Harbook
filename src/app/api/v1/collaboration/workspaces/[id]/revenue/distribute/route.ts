import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { idParamSchema, parseBody, parseParams } from "@/server/core/validation";
import { distributeRevenueSchema } from "@/server/collaboration/collaboration-revenue.schemas";
import { distributeWorkspaceOrders } from "@/server/collaboration/revenue-share.service";

type Params = { id: string };

export const POST = withApi<Params>(
  async (req: NextRequest, { auth, params }) => {
    const { id } = parseParams(params, idParamSchema);
    const { limit } = await parseBody(req, distributeRevenueSchema);
    return ok(await distributeWorkspaceOrders(id, auth!.userId, limit));
  },
  {
    auth: true,
    requireVerifiedEmail: true,
    rateLimit: { limit: 6, windowSeconds: 60, name: "collab:revenue-distribute" },
  },
);
