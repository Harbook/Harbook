
import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { getPlatformSettings } from "@/server/payments/settings.service";
import { prisma } from "@/server/database/prisma";

export const GET = withApi(
  async (_req: NextRequest, { auth }) => {
    const settings = await getPlatformSettings();

    const gateways = await prisma.paymentGateway.findMany({
      where: { isEnabled: true },
      orderBy: { sortOrder: "asc" },
      select: {
        key: true,
        name: true,
        logoUrl: true,
        supportsPayments: true,
      },
    });

    const methods = gateways
      .filter((gateway) => gateway.supportsPayments)
      .map((gateway) => ({
        id: gateway.key,
        type:
          gateway.key === "stripe"
            ? "card"
            : gateway.key === "manual"
              ? "bank"
              : "wallet",
        label: gateway.name,
        logoUrl: gateway.logoUrl,
        isDefault: gateway.key === settings.defaultGatewayKey,
      }));

    return ok({
      methods,
      checkoutEnabled: settings.checkoutEnabled,
    });
  },
  { auth: false },
);
