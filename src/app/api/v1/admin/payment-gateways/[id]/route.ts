import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { noContent, ok } from "@/server/core/response";
import { idParamSchema, parseBody, parseParams, z } from "@/server/core/validation";
import { deleteGateway, getGateway, updateGateway } from "@/server/payments/gateway.service";
import { invalidateCurrencySupportCache } from "@/server/marketplace/pricing.service";

type Params = { id: string };

const updateSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  logoUrl: z.string().url().nullish(),
  description: z.string().max(500).nullish(),
  docsUrl: z.string().url().nullish(),
  mode: z.enum(["SANDBOX", "LIVE"]).optional(),
  isEnabled: z.boolean().optional(),
  isFeatured: z.boolean().optional(),
  supportsPayments: z.boolean().optional(),
  supportsPayouts: z.boolean().optional(),
  supportsSubscriptions: z.boolean().optional(),
  feeType: z.enum(["FREE", "FIXED", "PERCENT", "FIXED_PLUS_PERCENT"]).optional(),
  feeFixedCents: z.coerce.number().int().min(0).optional(),
  feePercentBps: z.coerce.number().int().min(0).max(10_000).optional(),
  feeCurrencyCode: z.string().max(6).nullish(),
  supportedCurrencies: z.array(z.string().length(3)).max(50).optional(),
  publicConfig: z.record(z.unknown()).optional(),
  sortOrder: z.coerce.number().int().min(0).optional(),
  // CHANGE (gateway-console): webhook subscription + charge window.
  webhookEnabled: z.boolean().optional(),
  webhookEvents: z.array(z.string().trim().min(1).max(120)).max(60).optional(),
  minAmountCents: z.coerce.number().int().min(0).nullish(),
  maxAmountCents: z.coerce.number().int().min(0).nullish(),
});

export const GET = withApi<Params>(
  async (_req: NextRequest, { auth, params }) => {
    const { id } = parseParams(params, idParamSchema);
    return ok({ gateway: await getGateway(id, { permissions: auth!.permissions }) });
  },
  { auth: true },
);

export const PATCH = withApi<Params>(
  async (req: NextRequest, { params }) => {
    const { id } = parseParams(params, idParamSchema);
    const input = await parseBody(req, updateSchema);
    const gateway = await updateGateway(id, input);
    // CHANGE (dynamic-gateways): supportedCurrencies, isEnabled and
    // supportsPayments all feed the pricing chargeability census, so it must
    // not serve a stale answer for the next 30 seconds.
    invalidateCurrencySupportCache();
    return ok({ gateway });
  },
  {
    auth: true,
    permissions: ["admin:finance"],
    rateLimit: { limit: 60, windowSeconds: 60, name: "admin:gateways:update" },
  },
);

export const DELETE = withApi<Params>(
  async (_req: NextRequest, { params }) => {
    const { id } = parseParams(params, idParamSchema);
    await deleteGateway(id);
    // CHANGE (dynamic-gateways): removing a gateway can remove the only
    // provider that supported a currency.
    invalidateCurrencySupportCache();
    return noContent();
  },
  { auth: true, permissions: ["admin:finance"] },
);
