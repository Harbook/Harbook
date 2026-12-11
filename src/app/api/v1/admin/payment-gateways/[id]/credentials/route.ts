import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { idParamSchema, parseBody, parseParams, z } from "@/server/core/validation";
import { setGatewayCredentials } from "@/server/payments/gateway.service";

type Params = { id: string };

/**
 * The credentials payload shape depends on the adapter. We accept any
 * object and let the adapter's validateCredentials() + required-field checks
 * run server-side.
 */
const schema = z.object({ credentials: z.record(z.unknown()) });

export const POST = withApi<Params>(
  async (req: NextRequest, { params }) => {
    const { id } = parseParams(params, idParamSchema);
    const { credentials } = await parseBody(req, schema);
    const gateway = await setGatewayCredentials(id, credentials);
    return ok({ gateway });
  },
  {
    auth: true,
    permissions: ["admin:finance"],
    rateLimit: { limit: 10, windowSeconds: 60, name: "admin:gateways:credentials" },
  },
);
