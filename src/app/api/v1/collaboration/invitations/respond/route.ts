import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { parseBody } from "@/server/core/validation";
import { respondInvitationSchema } from "@/server/collaboration/collaboration.schemas";
import { respondToInvitation } from "@/server/collaboration/membership.service";

export const POST = withApi(
  async (req: NextRequest, { auth }) => {
    const input = await parseBody(req, respondInvitationSchema);
    const result = await respondToInvitation(
      auth!.userId,
      input.token
        ? { token: input.token, accept: input.accept }
        : { invitationId: input.invitationId!, accept: input.accept },
    );
    return ok(result);
  },
  { auth: true, rateLimit: { limit: 20, windowSeconds: 60, name: "collab:invite-respond" } },
);
