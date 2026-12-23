import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { idParamSchema, parseBody, parseParams } from "@/server/core/validation";
import { updateApplicationSchema } from "@/server/collaboration/collaboration-application.schemas";
import {
  getMyApplication,
  updateApplication,
  withdrawApplication,
} from "@/server/collaboration/application.service";

type Params = { id: string };

export const GET = withApi<Params>(
  async (_req: NextRequest, { auth, params }) => {
    const { id } = parseParams(params, idParamSchema);
    return ok({ application: await getMyApplication(auth!.userId, id) });
  },
  { auth: true },
);

export const PATCH = withApi<Params>(
  async (req: NextRequest, { auth, params }) => {
    const { id } = parseParams(params, idParamSchema);
    const input = await parseBody(req, updateApplicationSchema);
    return ok({ application: await updateApplication(auth!.userId, id, input) });
  },
  { auth: true, rateLimit: { limit: 60, windowSeconds: 60, name: "collab:application-update" } },
);

export const DELETE = withApi<Params>(
  async (_req: NextRequest, { auth, params }) => {
    const { id } = parseParams(params, idParamSchema);
    return ok({ application: await withdrawApplication(auth!.userId, id) });
  },
  { auth: true, rateLimit: { limit: 20, windowSeconds: 60, name: "collab:application-withdraw" } },
);
