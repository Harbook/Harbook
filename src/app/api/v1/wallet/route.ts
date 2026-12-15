import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { listWallets } from "@/server/wallet/wallet.service";

export const GET = withApi(
  async (_req: NextRequest, { auth }) => {
    const wallets = await listWallets(auth!.userId);
    return ok({ wallets });
  },
  { auth: true },
);
