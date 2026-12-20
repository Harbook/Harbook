import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { idParamSchema, parseParams } from "@/server/core/validation";
import { testGatewayConnection } from "@/server/payments/gateway.service";

type Params = { id: string };

/**
 * CHANGE (gateway-console): configuration probe. Never moves money — it
 * validates the adapter, the encrypted envelope, required fields and the
 * adapter's own rules, then stores the result for the health panel.
 */
export const POST = withApi<Params>(
  async (_req: NextRequest, { params }) => {
    const { id } = parseParams(params, idParamSchema);
    return ok({ result: await testGatewayConnection(id) });
  },
  {
    auth: true,
    permissions: ["admin:finance"],
    rateLimit: { limit: 20, windowSeconds: 60, name: "admin:gateways:test" },
  },
);
