import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { idParamSchema, parseParams, z } from "@/server/core/validation";
import { abandonBranch, getBranch } from "@/server/collaboration/branch.service";

type Params = { id: string; branchId: string };
const paramsSchema = idParamSchema.extend({ branchId: z.string().min(1).max(64) });

export const GET = withApi<Params>(
  async (_req: NextRequest, { auth, params }) => {
    const { id, branchId } = parseParams(params, paramsSchema);
    return ok({ branch: await getBranch(id, auth!.userId, branchId) });
  },
  { auth: true },
);

export const DELETE = withApi<Params>(
  async (_req: NextRequest, { auth, params }) => {
    const { id, branchId } = parseParams(params, paramsSchema);
    return ok(await abandonBranch(id, auth!.userId, branchId));
  },
  { auth: true },
);
