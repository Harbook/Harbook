import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { idParamSchema, parseParams, z } from "@/server/core/validation";
import { getWithdrawal } from "@/server/collaboration/withdrawal.service";

type Params = { id: string; requestId: string };
const paramsSchema = idParamSchema.extend({ requestId: z.string().min(1).max(64) });

export const GET = withApi<Params>(
  async (_req: NextRequest, { auth, params }) => {
    const { id, requestId } = parseParams(params, paramsSchema);
    return ok(await getWithdrawal(id, auth!.userId, requestId));
  },
  { auth: true },
);
