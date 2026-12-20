import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { created, ok } from "@/server/core/response";
import { idParamSchema, parseBody, parseParams } from "@/server/core/validation";
import { createCreditSchema } from "@/server/collaboration/collaboration-attribution.schemas";
import { createCredit, listCredits } from "@/server/collaboration/credit.service";

type Params = { id: string };

export const GET = withApi<Params>(
  async (_req: NextRequest, { auth, params }) => {
    const { id } = parseParams(params, idParamSchema);
    return ok(await listCredits(id, auth!.userId));
  },
  { auth: true },
);

export const POST = withApi<Params>(
  async (req: NextRequest, { auth, params }) => {
    const { id } = parseParams(params, idParamSchema);
    const input = await parseBody(req, createCreditSchema);
    return created({ credit: await createCredit(id, auth!.userId, input) });
  },
  { auth: true, rateLimit: { limit: 60, windowSeconds: 60, name: "collab:credit" } },
);
