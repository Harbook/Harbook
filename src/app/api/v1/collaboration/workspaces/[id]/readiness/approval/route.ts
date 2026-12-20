import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { idParamSchema, parseParams } from "@/server/core/validation";
import {
  approvePublication,
  revokePublicationApproval,
} from "@/server/collaboration/readiness.service";

type Params = { id: string };

export const POST = withApi<Params>(
  async (_req: NextRequest, { auth, params }) => {
    const { id } = parseParams(params, idParamSchema);
    return ok(await approvePublication(id, auth!.userId));
  },
  { auth: true, rateLimit: { limit: 20, windowSeconds: 60, name: "collab:publication-approve" } },
);

export const DELETE = withApi<Params>(
  async (_req: NextRequest, { auth, params }) => {
    const { id } = parseParams(params, idParamSchema);
    return ok(await revokePublicationApproval(id, auth!.userId));
  },
  { auth: true },
);
