import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { listMyInvitations } from "@/server/collaboration/membership.service";

export const GET = withApi(
  async (_req: NextRequest, { auth }) => {
    return ok({ invitations: await listMyInvitations(auth!.userId) });
  },
  { auth: true },
);
