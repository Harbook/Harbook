import type { NextRequest } from "next/server";
import { prisma } from "@/server/database/prisma";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { getPlatformSettings } from "@/server/payments/settings.service";
import { getAdapter } from "@/server/payments/gateway-registry";

/**
 * Payout providers the admin has enabled, for the seller-facing wallet UI.
 * Only public presentation fields are returned — never credentials.
 *
 * CHANGE (wallet): filter by the adapter's onboarding capability, matching
 * connect.service.listPayoutProviders(). Previously a gateway that declares
 * supportsPayouts but cannot create accounts was listed, and the seller hit a
 * dead end when starting onboarding.
 */
export const GET = withApi(
  async (_req: NextRequest) => {
    const settings = await getPlatformSettings();

    const rows = await prisma.paymentGateway.findMany({
      where: { isEnabled: true, supportsPayouts: true },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      select: {
        key: true,
        name: true,
        logoUrl: true,
        description: true,
        mode: true,
        adapter: true,
        credentialsEncrypted: true,
        supportedCurrencies: true,
      },
    });

    const providers = rows
      .filter((row) => Boolean(getAdapter(row.adapter)?.createPayoutAccount))
      .map((row) => ({
        key: row.key,
        name: row.name,
        logoUrl: row.logoUrl,
        description: row.description,
        mode: row.mode,
        isDefault: row.key === settings.defaultGatewayKey,
        isReady: row.credentialsEncrypted !== null,
        currencies: Array.isArray(row.supportedCurrencies)
          ? row.supportedCurrencies.filter((code): code is string => typeof code === "string")
          : [],
      }));

    return ok({ providers, payoutsEnabled: settings.payoutsEnabled });
  },
  { auth: true },
);
