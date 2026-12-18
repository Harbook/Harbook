import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { idParamSchema, parseBody, parseParams, z } from "@/server/core/validation";
import { setGatewayCredentials } from "@/server/payments/gateway.service";
import { invalidateCurrencySupportCache } from "@/server/marketplace/pricing.service";

type Params = { id: string };

/**
 * The credentials payload shape depends on the adapter. We accept any object
 * and let the adapter's validateCredentials() + required-field checks run
 * server-side.
 *
 * CHANGE (gateway-console): `merge` keeps untouched secrets so an admin can
 * rotate one key without re-entering the whole set.
 */
const schema = z.object({
  credentials: z.record(z.unknown()),
  merge: z.boolean().default(false),
});

export const POST = withApi<Params>(
  async (req: NextRequest, { params }) => {
    const { id } = parseParams(params, idParamSchema);
    const { credentials, merge } = await parseBody(req, schema);
    const gateway = await setGatewayCredentials(id, credentials, { merge });
    // CHANGE (dynamic-gateways): storing credentials is exactly what flips a
    // gateway from "not ready" to "chargeable" in the pricing census, so the
    // cached answer must be dropped immediately.
    invalidateCurrencySupportCache();
    return ok({ gateway });
  },
  {
    auth: true,
    permissions: ["admin:finance"],
    rateLimit: { limit: 20, windowSeconds: 60, name: "admin:gateways:credentials" },
  },
);
