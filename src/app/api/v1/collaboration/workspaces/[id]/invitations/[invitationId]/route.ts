import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { idParamSchema, parseParams, z } from "@/server/core/validation";
import { revokeInvitation } from "@/server/collaboration/membership.service";

type Params = { id: string; invitationId: string };
const paramsSchema = idParamSchema.extend({ invitationId: z.string().min(1).max(64) });

export const DELETE = withApi<Params>(
  async (_req: NextRequest, { auth, params }) => {
    const { id, invitationId } = parseParams(params, paramsSchema);
    return ok(await revokeInvitation(id, auth!.userId, invitationId));
  },
  { auth: true },
);
