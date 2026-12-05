import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { idParamSchema, parseParams } from "@/server/core/validation";
import { deleteJob, getJob, processJob } from "@/server/formatting/formatting.service";

type Params = { id: string };

export const GET = withApi<Params>(
  async (_req: NextRequest, { auth, params }) => {
    const { id } = parseParams(params, idParamSchema);
    return ok({ job: await getJob(auth!.userId, id) });
  },
  { auth: true, permissions: ["export:use"] },
);

/** Retry a failed or stuck job on demand. */
export const POST = withApi<Params>(
  async (_req: NextRequest, { auth, params }) => {
    const { id } = parseParams(params, idParamSchema);
    await getJob(auth!.userId, id);
    const job = await processJob(id);
    return ok({ job });
  },
  {
    auth: true,
    permissions: ["export:use"],
    rateLimit: { limit: 10, windowSeconds: 60, name: "formatting:jobs:retry" },
  },
);

export const DELETE = withApi<Params>(
  async (_req: NextRequest, { auth, params }) => {
    const { id } = parseParams(params, idParamSchema);
    await deleteJob(auth!.userId, id);
    return ok({ deleted: true });
  },
  { auth: true, permissions: ["export:use"] },
);
