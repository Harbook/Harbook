import { NextRequest, NextResponse } from "next/server";
import { handleWebhookEvent, verifyWebhookSignature } from "@/server/bot/github-webhook.service";
import { createLogger } from "@/server/core/logger";

const logger = createLogger("webhooks:github");

export async function POST(req: NextRequest): Promise<NextResponse> {
  const signature = req.headers.get("x-hub-signature-256");
  const payload = await req.text();

  if (signature && !verifyWebhookSignature(payload, signature)) {
    logger.warn("Invalid webhook signature");
    return NextResponse.json({ error: "Invalid signature" }, { status: 401 });
  }

  try {
    const event = JSON.parse(payload);
    await handleWebhookEvent(event);
    return NextResponse.json({ success: true });
  } catch (error) {
    logger.error({ err: error }, "Webhook processing failed");
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Unknown error" },
      { status: 500 },
    );
  }
}
