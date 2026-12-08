import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { handleGatewayWebhook } from "@/server/payments/webhook.service";
import { createLogger } from "@/server/core/logger";
import { isAppError } from "@/server/core/errors";

const logger = createLogger("webhook-route");

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Public provider webhook endpoint: /api/v1/webhooks/<gatewayKey>
 *
 * Deliberately NOT wrapped in withApi:
 * - the raw body must reach the adapter untouched for signature verification,
 * - there is no session, CSRF origin or JSON content-type guarantee,
 * - provider retries must not be rate limited per user.
 *
 * Configure this URL in the gateway dashboard and store its signing secret in
 * Admin -> Payment gateways -> Credentials.
 */
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ gateway: string }> },
) {
  const { gateway } = await params;
  const rawBody = await req.text();

  const headers: Record<string, string | null> = {};
  req.headers.forEach((value, key) => {
    headers[key.toLowerCase()] = value;
  });

  const signature =
    headers["stripe-signature"] ??
    headers["x-signature"] ??
    headers["x-hub-signature-256"] ??
    headers["x-webhook-signature"] ??
    null;

  try {
    const result = await handleGatewayWebhook(gateway, { rawBody, signature, headers });
    return NextResponse.json({ received: true, ...result }, { status: 200 });
  } catch (error) {
    const status = isAppError(error) ? error.status : 500;
    logger.error({ err: error, gateway }, "Webhook delivery rejected");
    // 4xx tells the provider to stop retrying a malformed/unauthorized call;
    // 5xx keeps the delivery in the provider queue for a later retry.
    return NextResponse.json(
      { received: false, error: error instanceof Error ? error.message : "Webhook failed" },
      { status: status >= 500 ? 500 : 400 },
    );
  }
}

/** Some gateways probe the endpoint with GET before enabling it. */
export async function GET() {
  return NextResponse.json({ ok: true }, { status: 200 });
}