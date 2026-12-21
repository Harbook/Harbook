import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { idParamSchema, parseParams } from "@/server/core/validation";
import { submitApplication } from "@/server/collaboration/application.service";

type Params = { id: string };

export const POST = withApi<Params>(
  async (_req: NextRequest, { auth, params }) => {
    const { id } = parseParams(params, idParamSchema);
    return ok({ application: await submitApplication(auth!.userId, id) });
  },
  {
    auth: true,
    requireVerifiedEmail: true,
    rateLimit: { limit: 10, windowSeconds: 300, name: "collab:application-submit" },
  },
);
