import type { NextRequest } from "next/server";
import { prisma } from "@/server/database/prisma";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { idParamSchema, parseParams } from "@/server/core/validation";
import { notFound, badRequest } from "@/server/core/errors";
import { handleGatewayWebhook } from "@/server/payments/webhook.service";

type Params = { id: string };

export const POST = withApi<Params>(
  async (_req: NextRequest, { params }) => {
    const { id } = parseParams(params, idParamSchema);
    const event = await prisma.webhookEvent.findUnique({ where: { id } });
    if (!event) throw notFound("Webhook event not found");
    if (event.status !== "FAILED") {
      throw badRequest("Only failed events can be retried");
    }

    const payload = event.payload as unknown;
    const rawBody = typeof payload === "string" ? payload : JSON.stringify(payload);

    await prisma.webhookEvent.delete({ where: { id } });

    try {
      await handleGatewayWebhook(event.provider, {
        rawBody,
        signature: null,
        headers: {},
      });
      return ok({ retried: true });
    } catch (error) {
      return ok({ retried: false, error: error instanceof Error ? error.message : String(error) });
    }
  },
  {
    auth: true,
    permissions: ["admin:finance"],
    rateLimit: { limit: 10, windowSeconds: 60, name: "admin:webhooks:retry" },
  },
);
