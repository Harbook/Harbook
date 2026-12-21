import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { idParamSchema, parseBody, parseParams, z } from "@/server/core/validation";
import { cancelWithdrawalSchema } from "@/server/collaboration/collaboration-withdrawal.schemas";
import { cancelWithdrawal } from "@/server/collaboration/withdrawal.service";

type Params = { id: string; requestId: string };
const paramsSchema = idParamSchema.extend({ requestId: z.string().min(1).max(64) });

export const POST = withApi<Params>(
  async (req: NextRequest, { auth, params }) => {
    const { id, requestId } = parseParams(params, paramsSchema);
    const { note } = await parseBody(req, cancelWithdrawalSchema);
    return ok({ request: await cancelWithdrawal(id, auth!.userId, requestId, note) });
  },
  { auth: true, rateLimit: { limit: 20, windowSeconds: 60, name: "collab:withdrawal-cancel" } },
);
