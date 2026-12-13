import { createHmac, timingSafeEqual } from "crypto";
import { after } from "next/server";
import { createLogger } from "@/server/core/logger";
import {
  handleWebhookEvent,
  type WebhookEvent,
} from "@/server/bot/github-webhook.service";
import {
  appApiRequest,
  isAppAuthConfigured,
  repoPath,
} from "@/server/bot/github-app-auth.service";

/**
 * GitHub Webhook receiver.
 *
 * Flow:
 *   1. Verify HMAC signature (fail-closed: the secret is REQUIRED).
 *   2. ACK immediately — GitHub times deliveries out after 10 seconds.
 *   3. Process in the background via after(): DB tracking, logs, config gates.
 *   4. Publish a check run under the harbook-bot[bot] installation identity.
 *
 * Configure the GitHub App webhook to point at:
 *   https://<your-domain>/api/v1/bot/webhook
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const logger = createLogger("bot:webhook-route");

function verifySignature(raw: string, signature: string, secret: string): boolean {
  if (!signature.startsWith("sha256=")) return false;
  const digest = `sha256=${createHmac("sha256", secret).update(raw).digest("hex")}`;
  const a = Buffer.from(signature);
  const b = Buffer.from(digest);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

async function processDelivery(
  payload: WebhookEvent,
  eventName: string,
): Promise<void> {
  let conclusion: "success" | "failure" = "success";

  try {
    await handleWebhookEvent(payload);
  } catch (error) {
    conclusion = "failure";
    logger.error({ err: error, action: payload.action }, "Webhook handling failed");
  }

  const sha = payload.pull_request?.head.sha ?? payload.check_suite?.head_sha;
  const owner = payload.repository?.owner?.login;
  const repo = payload.repository?.name;

  if (!sha || !owner || !repo || !isAppAuthConfigured()) return;

  try {
    // CHANGE (security/ssrf): use repoPath() to safely build the API path.
    // This encodes owner/repo and validates the path shape before concatenation,
    // preventing path traversal or host redirection via malicious payload values.
    const checkRunsPath = repoPath(owner, repo, "/check-runs");
    
    await appApiRequest(checkRunsPath, {
      method: "POST",
      body: JSON.stringify({
        name: "Harbook Bot · Platform",
        head_sha: sha,
        status: "completed",
        conclusion,
        output: {
          title:
            conclusion === "success"
              ? "Platform bot processed this event"
              : "Platform bot failed to process this event",
          summary: `Event: ${eventName} | Action: ${payload.action} | Repository: ${owner}/${repo}`,
        },
      }),
    });
  } catch (error) {
    logger.warn({ err: error }, "Could not publish app check run (non-fatal)");
  }
}

export async function POST(req: Request): Promise<Response> {
  const secret = process.env.GITHUB_WEBHOOK_SECRET;
  if (!secret) {
    logger.error("GITHUB_WEBHOOK_SECRET is not configured; rejecting delivery");
    return Response.json({ error: "Webhook secret not configured" }, { status: 503 });
  }

  const raw = await req.text();
  const signature = req.headers.get("x-hub-signature-256") ?? "";
  if (!verifySignature(raw, signature, secret)) {
    logger.warn("Invalid webhook signature; rejecting delivery");
    return Response.json({ error: "Invalid signature" }, { status: 401 });
  }

  const eventName = req.headers.get("x-github-event") ?? "";

  if (eventName === "ping") {
    return Response.json({ ok: true, pong: true });
  }

  if (eventName !== "pull_request" && eventName !== "check_suite") {
    return Response.json({ ok: true, ignored: eventName });
  }

  let payload: WebhookEvent;
  try {
    payload = JSON.parse(raw) as WebhookEvent;
  } catch {
    return Response.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  // ACK first, then process. Prevents GitHub redelivery storms on slow work.
  after(() => processDelivery(payload, eventName));

  return Response.json({ ok: true, accepted: true });
}