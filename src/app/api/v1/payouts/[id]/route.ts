import type { NextRequest } from "next/server";
import { prisma } from "@/server/database/prisma";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { idParamSchema, parseParams } from "@/server/core/validation";
import { forbidden, notFound } from "@/server/core/errors";
import { hasPermission } from "@/config/permissions";

type Params = { id: string };

export const GET = withApi<Params>(
  async (req: NextRequest, { auth, params }) => {
    const { id } = parseParams(params, idParamSchema);
    const payout = await prisma.payout.findUnique({ where: { id } });
    if (!payout) throw notFound("Payout not found");

    const isAdmin = hasPermission(auth!.permissions, "admin:finance");
    if (payout.userId !== auth!.userId && !isAdmin) throw forbidden();

    return ok({ payout });
  },
  { auth: true },
);
