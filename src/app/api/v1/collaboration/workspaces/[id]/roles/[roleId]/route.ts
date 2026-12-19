import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { idParamSchema, parseParams, z } from "@/server/core/validation";
import { deleteCustomRole } from "@/server/collaboration/workspace.service";

type Params = { id: string; roleId: string };
const paramsSchema = idParamSchema.extend({ roleId: z.string().min(1).max(64) });

export const DELETE = withApi<Params>(
  async (_req: NextRequest, { auth, params }) => {
    const { id, roleId } = parseParams(params, paramsSchema);
    return ok(await deleteCustomRole(id, auth!.userId, roleId));
  },
  { auth: true },
);
