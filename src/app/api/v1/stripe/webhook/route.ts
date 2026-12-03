import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { prisma } from "@/server/database/prisma";
import { isAppError } from "@/server/core/errors";
import { handleApiError } from "@/server/core/response";
import { createLogger } from "@/server/core/logger";
import { metrics, METRIC_NAMES } from "@/server/observability/metrics";
import { captureHandledError } from "@/server/observability/sentry";
import { nanoid } from "nanoid";
import { decryptCredentials } from "@/server/payments/credentials.crypto";
import { handleGatewayWebhook } from "@/server/payments/webhook.service";
import type { StripeCredentials } from "@/server/payments/adapters/stripe.adapter";

const logger = createLogger("stripe-webhook");

export async function POST(req: NextRequest): Promise<Response> {
  const requestId = nanoid();
  try {
    const signature = req.headers.get("stripe-signature");
    if (!signature) {
      metrics.inc(METRIC_NAMES.WEBHOOK_FAILED, 1, "Failed webhooks");
      return NextResponse.json(
        { success: false, error: { code: "BAD_REQUEST", message: "Missing stripe-signature" } },
        { status: 400 },
      );
    }

    const rawBody = await req.text();

    const gateways = await prisma.paymentGateway.findMany({
      where: { adapter: "stripe", isEnabled: true, credentialsEncrypted: { not: null } },
    });

    let processed = false;
    let eventId = "";

    for (const gateway of gateways) {
      const credentials = decryptCredentials<StripeCredentials>(gateway.credentialsEncrypted!);
      try {
        const result = await handleGatewayWebhook(gateway.key, {
          rawBody,
          signature,
          headers: { "stripe-signature": signature },
        });

        if (result.processed) {
          processed = true;
          eventId = result.eventId;
          break;
        }
      } catch (error) {
        logger.warn(
          { err: error, gatewayKey: gateway.key },
          "Gateway webhook processing failed, trying next",
        );
      }
    }

    if (!processed) {
      metrics.inc(METRIC_NAMES.WEBHOOK_FAILED, 1, "Failed webhooks");
      return NextResponse.json(
        {
          success: false,
          error: { code: "BAD_REQUEST", message: "No matching Stripe gateway processed the event" },
        },
        { status: 400 },
      );
    }

    metrics.inc(METRIC_NAMES.WEBHOOK_RECEIVED, 1, "Received webhooks");
    return NextResponse.json(
      { success: true, received: true, processed: true, eventId },
      { headers: { "x-request-id": requestId } },
    );
  } catch (error) {
    if (isAppError(error)) logger.warn({ err: error, requestId }, "Stripe webhook rejected");
    else captureHandledError(error, { requestId, source: "stripe-webhook" });
    return handleApiError(error, requestId);
  }
}
