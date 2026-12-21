import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { idParamSchema, parseBody, parseParams } from "@/server/core/validation";
import { transferOwnershipSchema } from "@/server/collaboration/collaboration.schemas";
import { transferOwnership } from "@/server/collaboration/membership.service";

type Params = { id: string };

export const POST = withApi<Params>(
  async (req: NextRequest, { auth, params }) => {
    const { id } = parseParams(params, idParamSchema);
    const input = await parseBody(req, transferOwnershipSchema);
    return ok(await transferOwnership(id, auth!.userId, input.userId));
  },
  { auth: true, rateLimit: { limit: 5, windowSeconds: 60, name: "collab:transfer" } },
);
