import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { created, ok } from "@/server/core/response";
import { idParamSchema, parseBody, parseParams } from "@/server/core/validation";
import { inviteMemberSchema } from "@/server/collaboration/collaboration.schemas";
import { inviteMember, listInvitations } from "@/server/collaboration/membership.service";

type Params = { id: string };

export const GET = withApi<Params>(
  async (_req: NextRequest, { auth, params }) => {
    const { id } = parseParams(params, idParamSchema);
    return ok({ invitations: await listInvitations(id, auth!.userId) });
  },
  { auth: true },
);

export const POST = withApi<Params>(
  async (req: NextRequest, { auth, params }) => {
    const { id } = parseParams(params, idParamSchema);
    const input = await parseBody(req, inviteMemberSchema);
    return created(await inviteMember(id, auth!.userId, input));
  },
  {
    auth: true,
    requireVerifiedEmail: true,
    rateLimit: { limit: 20, windowSeconds: 60, name: "collab:invite" },
  },
);
