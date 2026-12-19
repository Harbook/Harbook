import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { created, paginated } from "@/server/core/response";
import { idParamSchema, parseBody, parseParams, parseQuery } from "@/server/core/validation";
import {
  createWithdrawalSchema,
  listWithdrawalsSchema,
} from "@/server/collaboration/collaboration-withdrawal.schemas";
import { createWithdrawal, listWithdrawals } from "@/server/collaboration/withdrawal.service";

type Params = { id: string };

export const GET = withApi<Params>(
  async (req: NextRequest, { auth, params }) => {
    const { id } = parseParams(params, idParamSchema);
    const query = parseQuery(req, listWithdrawalsSchema);
    const result = await listWithdrawals(id, auth!.userId, query);
    return paginated(result.items, result.meta);
  },
  { auth: true },
);

export const POST = withApi<Params>(
  async (req: NextRequest, { auth, params }) => {
    const { id } = parseParams(params, idParamSchema);
    const input = await parseBody(req, createWithdrawalSchema);
    return created({ request: await createWithdrawal(id, auth!.userId, input) });
  },
  {
    auth: true,
    requireVerifiedEmail: true,
    rateLimit: { limit: 10, windowSeconds: 60, name: "collab:withdrawal-create" },
  },
);
