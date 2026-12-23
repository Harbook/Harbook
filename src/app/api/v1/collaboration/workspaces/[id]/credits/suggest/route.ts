import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { idParamSchema, parseParams } from "@/server/core/validation";
import { suggestCredits } from "@/server/collaboration/credit.service";

type Params = { id: string };

export const POST = withApi<Params>(
  async (_req: NextRequest, { auth, params }) => {
    const { id } = parseParams(params, idParamSchema);
    return ok(await suggestCredits(id, auth!.userId));
  },
  { auth: true, rateLimit: { limit: 10, windowSeconds: 60, name: "collab:credit-suggest" } },
);
