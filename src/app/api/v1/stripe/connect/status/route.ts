import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { refreshConnectStatus } from "@/server/wallet/connect.service";

/** Legacy alias kept for older clients. */
export const GET = withApi(
  async (_req: NextRequest, { auth }) => {
    const status = await refreshConnectStatus(auth!.userId);
    return ok({ connect: status });
  },
  { auth: true, permissions: ["wallet:payout"] },
);
