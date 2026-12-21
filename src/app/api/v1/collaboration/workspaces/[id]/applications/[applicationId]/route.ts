import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { idParamSchema, parseParams, z } from "@/server/core/validation";
import { getWorkspaceApplication } from "@/server/collaboration/application-inbox.service";

type Params = { id: string; applicationId: string };
const paramsSchema = idParamSchema.extend({ applicationId: z.string().min(1).max(64) });

export const GET = withApi<Params>(
  async (_req: NextRequest, { auth, params }) => {
    const { id, applicationId } = parseParams(params, paramsSchema);
    return ok({ application: await getWorkspaceApplication(id, auth!.userId, applicationId) });
  },
  { auth: true },
);
