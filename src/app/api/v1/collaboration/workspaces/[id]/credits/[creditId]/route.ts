import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { idParamSchema, parseBody, parseParams, z } from "@/server/core/validation";
import { updateCreditSchema } from "@/server/collaboration/collaboration-attribution.schemas";
import { deleteCredit, updateCredit } from "@/server/collaboration/credit.service";

type Params = { id: string; creditId: string };
const paramsSchema = idParamSchema.extend({ creditId: z.string().min(1).max(64) });

export const PATCH = withApi<Params>(
  async (req: NextRequest, { auth, params }) => {
    const { id, creditId } = parseParams(params, paramsSchema);
    const input = await parseBody(req, updateCreditSchema);
    return ok({ credit: await updateCredit(id, auth!.userId, creditId, input) });
  },
  { auth: true },
);

export const DELETE = withApi<Params>(
  async (_req: NextRequest, { auth, params }) => {
    const { id, creditId } = parseParams(params, paramsSchema);
    return ok(await deleteCredit(id, auth!.userId, creditId));
  },
  { auth: true },
);
