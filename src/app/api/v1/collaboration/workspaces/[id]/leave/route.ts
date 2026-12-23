import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { idParamSchema, parseParams } from "@/server/core/validation";
import { leaveWorkspace } from "@/server/collaboration/membership.service";

type Params = { id: string };

export const POST = withApi<Params>(
  async (_req: NextRequest, { auth, params }) => {
    const { id } = parseParams(params, idParamSchema);
    return ok(await leaveWorkspace(id, auth!.userId));
  },
  { auth: true },
);
