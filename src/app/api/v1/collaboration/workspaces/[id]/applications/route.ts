import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { idParamSchema, parseParams, parseQuery } from "@/server/core/validation";
import { listInboxSchema } from "@/server/collaboration/collaboration-application.schemas";
import { listWorkspaceApplications } from "@/server/collaboration/application-inbox.service";

type Params = { id: string };

export const GET = withApi<Params>(
  async (req: NextRequest, { auth, params }) => {
    const { id } = parseParams(params, idParamSchema);
    const query = parseQuery(req, listInboxSchema);
    const result = await listWorkspaceApplications(id, auth!.userId, query);
    return ok({ applications: result.items, meta: result.meta, counts: result.counts });
  },
  { auth: true },
);
