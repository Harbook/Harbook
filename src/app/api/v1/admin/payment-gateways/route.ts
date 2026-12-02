import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { created, ok } from "@/server/core/response";
import { parseBody, parseQuery, z, paginationQuerySchema } from "@/server/core/validation";
import {
  createGateway,
  listGateways,
  listGatewaysPaginated,
  listAdapters,
} from "@/server/payments/gateway.service";
import { listAdapters as listAdaptersFn } from "@/server/payments/gateway-registry";

const listQuery = paginationQuerySchema.extend({ paginated: z.coerce.boolean().optional() });

const createSchema = z.object({
  key: z.string().trim().min(2).max(40),
  slug: z.string().trim().min(2).max(60),
  adapter: z.string().trim().min(1).max(40),
  name: z.string().trim().min(1).max(120),
  logoUrl: z.string().url().nullish(),
  description: z.string().max(500).nullish(),
  docsUrl: z.string().url().nullish(),
  mode: z.enum(["SANDBOX", "LIVE"]).default("SANDBOX"),
  isEnabled: z.boolean().default(false),
  isFeatured: z.boolean().default(false),
  supportsPayments: z.boolean().optional(),
  supportsPayouts: z.boolean().optional(),
  supportsSubscriptions: z.boolean().optional(),
  feeType: z.enum(["FREE", "FIXED", "PERCENT", "FIXED_PLUS_PERCENT"]).default("FREE"),
  feeFixedCents: z.coerce.number().int().min(0).default(0),
  feePercentBps: z.coerce.number().int().min(0).max(10_000).default(0),
  feeCurrencyCode: z.string().max(6).nullish(),
  supportedCurrencies: z.array(z.string().length(3)).max(50).default([]),
  publicConfig: z.record(z.unknown()).optional(),
  sortOrder: z.coerce.number().int().min(0).default(0),
});

/** Public list (only enabled gateways) + admin paginated list (everything). */
export const GET = withApi(
  async (req: NextRequest, { auth }) => {
    const query = parseQuery(req, listQuery);
    const isAdmin = auth?.permissions.includes("admin:finance") === true;

    if (query.paginated && isAdmin) {
      const result = await listGatewaysPaginated(query);
      return ok({ gateways: result.items, meta: result.meta, adapters: listAdaptersFn() });
    }

    const gateways = await listGateways({ permissions: auth?.permissions ?? [] });
    return ok({ gateways, adapters: listAdapters() });
  },
  { auth: false }, // public read — admins see more
);

/** Admin: list with full detail. */
export const adminList = withApi(
  async (req: NextRequest) => {
    const query = parseQuery(req, listQuery);
    const result = await listGatewaysPaginated(query);
    return ok({ gateways: result.items, meta: result.meta, adapters: listAdaptersFn() });
  },
  { auth: true, permissions: ["admin:finance"] },
);

export const POST = withApi(
  async (req: NextRequest) => {
    const input = await parseBody(req, createSchema);
    const gateway = await createGateway(input);
    return created({ gateway });
  },
  { auth: true, permissions: ["admin:finance"], rateLimit: { limit: 30, windowSeconds: 60, name: "admin:gateways:create" } },
);