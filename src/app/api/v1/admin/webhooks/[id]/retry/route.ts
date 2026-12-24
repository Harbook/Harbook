import type { NextRequest } from "next/server";
import { prisma } from "@/server/database/prisma";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { idParamSchema, parseParams } from "@/server/core/validation";
import { notFound, badRequest } from "@/server/core/errors";
import { handleGatewayWebhook } from "@/server/payments/webhook.service";

type Params = { id: string };

/**
 * CHANGE (gateway-console): two fixes.
 * 1. Replays are server-initiated, so they must be marked `trusted` — otherwise
 *    every adapter rejects them for a missing signature.
 * 2. The stored event is restored when the replay fails, so a retry never
 *    destroys the audit trail.
 * IGNORED events can also be retried after an admin subscribes to the event.
 */
export const POST = withApi<Params>(
  async (_req: NextRequest, { params }) => {
    const { id } = parseParams(params, idParamSchema);
    const event = await prisma.webhookEvent.findUnique({ where: { id } });
    if (!event) throw notFound("Webhook event not found");
    if (event.status !== "FAILED" && event.status !== "IGNORED") {
      throw badRequest("Only failed or ignored events can be retried");
    }

    const payload = event.payload as unknown;
    const rawBody = typeof payload === "string" ? payload : JSON.stringify(payload);

    await prisma.webhookEvent.delete({ where: { id } });

    try {
      await handleGatewayWebhook(event.provider, {
        rawBody,
        signature: null,
        headers: {},
        trusted: true,
      });
      return ok({ retried: true });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      // Restore the record so the delivery stays visible and retryable.
      await prisma.webhookEvent.create({
        data: {
          provider: event.provider,
          eventId: event.eventId,
          type: event.type,
          payload: event.payload as never,
          status: "FAILED",
          processedAt: new Date(),
          error: message.slice(0, 1000),
        },
      });
      return ok({ retried: false, error: message });
    }
  },
  {
    auth: true,
    permissions: ["admin:finance"],
    rateLimit: { limit: 10, windowSeconds: 60, name: "admin:webhooks:retry" },
  },
);
