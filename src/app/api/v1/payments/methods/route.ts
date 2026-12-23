import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { getPlatformSettings } from "@/server/payments/settings.service";
import { prisma } from "@/server/database/prisma";

/**
 * CHANGE (gateway-console): the previous version picked the payment method
 * type by provider name (`key === "stripe"`, `key === "manual"`), which broke
 * every gateway an admin adds from the dashboard.
 *
 * The type is now derived from the *integration strategy* (adapter), and any
 * gateway can override it from Admin → Payment gateways → Public config by
 * setting `methodType`. No provider name appears in this file.
 *
 * CHANGE (universal-only): the `stripe` entry was removed. Stripe is now just
 * another row in `PaymentGateway` using one of the generic adapters
 * (`rest-api` or `custom-webhook`), so the method type comes from the adapter
 * default or from `publicConfig.methodType`.
 */
const ADAPTER_METHOD_TYPE: Record<string, string> = {
  manual: "bank",
  "rest-api": "wallet",
  "custom-webhook": "wallet",
};

function resolveMethodType(adapter: string, publicConfig: unknown): string {
  const config =
    publicConfig && typeof publicConfig === "object" && !Array.isArray(publicConfig)
      ? (publicConfig as Record<string, unknown>)
      : {};
  if (typeof config.methodType === "string" && config.methodType.trim()) {
    return config.methodType.trim();
  }
  return ADAPTER_METHOD_TYPE[adapter] ?? "card";
}

export const GET = withApi(
  async (_req: NextRequest) => {
    const settings = await getPlatformSettings();

    // Only gateways that can actually take a charge are offered to buyers.
    const gateways = await prisma.paymentGateway.findMany({
      where: { isEnabled: true, supportsPayments: true, credentialsEncrypted: { not: null } },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      select: {
        key: true,
        name: true,
        logoUrl: true,
        adapter: true,
        mode: true,
        isFeatured: true,
        supportsSubscriptions: true,
        supportedCurrencies: true,
        minAmountCents: true,
        maxAmountCents: true,
        publicConfig: true,
      },
    });

    const methods = gateways.map((gateway) => ({
      id: gateway.key,
      type: resolveMethodType(gateway.adapter, gateway.publicConfig),
      label: gateway.name,
      logoUrl: gateway.logoUrl,
      mode: gateway.mode,
      isFeatured: gateway.isFeatured,
      supportsSubscriptions: gateway.supportsSubscriptions,
      supportedCurrencies: Array.isArray(gateway.supportedCurrencies)
        ? gateway.supportedCurrencies.filter((code): code is string => typeof code === "string")
        : [],
      minAmountCents: gateway.minAmountCents,
      maxAmountCents: gateway.maxAmountCents,
      isDefault: gateway.key === settings.defaultGatewayKey,
    }));

    return ok({
      methods,
      checkoutEnabled: settings.checkoutEnabled,
      checkoutDisabledMessage: settings.checkoutDisabledMessage,
    });
  },
  { auth: false },
);
