import { registerHandler } from "@/server/jobs/outbox.service";
import { createLogger } from "@/server/core/logger";
import type { OutboxHandler } from "@/server/jobs/outbox.service";

const logger = createLogger("jobs:schedules");

/**
 * Centralised topic → handler registry. Imported once at process start (from
 * `instrumentation.ts` or the first cron route that runs). Keeps handler
 * wiring colocated with the jobs system instead of scattered across routes.
 *
 * NOTE: handlers may declare a specific payload type (FanoutPayload, ...).
 * We store them as `OutboxHandler<unknown>` because the outbox dispatcher
 * already validates payloads per topic before invoking — the registry only
 * needs to forward the event.
 */
type LooseHandler = OutboxHandler<unknown>;

interface HandlerModule {
  handler: LooseHandler;
}

/**
 * Safely adapt a typed handler into the looser registry shape.
 * No runtime cast issues: the outbox worker already validates payloads.
 */
function adapt<T>(handler: OutboxHandler<T>): LooseHandler {
  return handler as unknown as LooseHandler;
}

const handlerModules: Record<string, () => Promise<HandlerModule>> = {
  "feed.fanout": () =>
    import("@/server/feed/fanout.service").then((m) => ({ handler: adapt(m.fanoutHandler) })),
  "notifications.email": () =>
    import("@/server/notifications/email.service").then((m) => ({
      handler: adapt(m.emailNotificationHandler),
    })),
  "checkout.completed": () =>
    import("@/server/payments/webhook.service").then((m) => {
      // The webhook module may export the handler under a different name.
      // We probe common names and fall back to a clear runtime error.
      const candidate =
        (m as Record<string, unknown>).checkoutCompletedHandler ??
        (m as Record<string, unknown>).handleCheckoutCompleted ??
        (m as Record<string, unknown>).onCheckoutCompleted;
      if (typeof candidate !== "function") {
        throw new Error(
          "checkout.completed handler not found in @/server/payments/webhook.service (expected checkoutCompletedHandler | handleCheckoutCompleted | onCheckoutCompleted)",
        );
      }
      return { handler: adapt(candidate as OutboxHandler) };
    }),
  "payout.approved": () =>
    import("@/server/wallet/payout.service").then((m) => {
      const candidate =
        (m as Record<string, unknown>).payoutApprovedHandler ??
        (m as Record<string, unknown>).handlePayoutApproved ??
        (m as Record<string, unknown>).onPayoutApproved;
      if (typeof candidate !== "function") {
        throw new Error(
          "payout.approved handler not found in @/server/wallet/payout.service (expected payoutApprovedHandler | handlePayoutApproved | onPayoutApproved)",
        );
      }
      return { handler: adapt(candidate as OutboxHandler) };
    }),
  // CHANGE (collaboration): settle contributor revenue shares after release.
  "collaboration.revenue.distribute": () =>
    import("@/server/collaboration/revenue-share.service").then((m) => ({
      handler: adapt(m.revenueShareHandler),
    })),
  // CHANGE (collaboration): workspace events → notifications via the outbox.
  "collaboration.event": () =>
    import("@/server/collaboration/collaboration-notification.service").then((m) => ({
      handler: adapt(m.collaborationEventHandler),
    })),
};

let registered = false;

/**
 * Idempotent — safe to call from multiple cron entry points.
 * Lazy-imports each handler module so cold starts only load the handler
 * that actually runs.
 */
export async function registerAllHandlers(): Promise<void> {
  if (registered) return;
  registered = true;

  for (const [topic, loader] of Object.entries(handlerModules)) {
    registerHandler(topic, async (event) => {
      const { handler } = await loader();
      return handler(event);
    });
    logger.debug({ topic }, "Outbox handler registered");
  }
}
