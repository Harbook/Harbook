import { prisma } from "@/server/database/prisma";
import { createLogger } from "@/server/core/logger";

const logger = createLogger("renewal-service");

const GRACE_MS = 3 * 86_400_000; // 3 days before an unpaid period is flagged
const ABANDON_MS = 24 * 3_600_000; // an unopened checkout is dropped after a day

/**
 * Scheduled maintenance for subscription lifecycles.
 *
 * Providers with native recurring billing (Stripe) renew themselves through
 * webhooks; this job covers everything around that:
 *   1. finalise cancel-at-period-end once the paid period is over,
 *   2. flag paid-up subscriptions whose renewal invoice never arrived,
 *   3. expire trials that were never converted,
 *   4. clean up checkouts the reader abandoned before paying.
 *
 * Every branch is idempotent, so running it twice changes nothing.
 */
export async function processSubscriptionRenewals(): Promise<{
  canceled: number;
  markedPastDue: number;
  trialsExpired: number;
  abandoned: number;
}> {
  const now = new Date();

  const canceled = await prisma.subscription.updateMany({
    where: {
      status: { in: ["ACTIVE", "TRIALING", "PAST_DUE"] },
      cancelAtPeriodEnd: true,
      currentPeriodEnd: { lt: now },
    },
    data: { status: "CANCELED", canceledAt: now },
  });

  const markedPastDue = await prisma.subscription.updateMany({
    where: {
      status: "ACTIVE",
      cancelAtPeriodEnd: false,
      currentPeriodEnd: { lt: new Date(now.getTime() - GRACE_MS) },
    },
    data: { status: "PAST_DUE" },
  });

  const trialsExpired = await prisma.subscription.updateMany({
    where: {
      status: "TRIALING",
      cancelAtPeriodEnd: false,
      trialEndsAt: { lt: new Date(now.getTime() - GRACE_MS) },
      currentPeriodEnd: { lt: now },
    },
    data: { status: "PAST_DUE" },
  });

  // Never grant access for a checkout the reader never completed.
  const abandoned = await prisma.subscription.updateMany({
    where: {
      status: "INCOMPLETE",
      createdAt: { lt: new Date(now.getTime() - ABANDON_MS) },
    },
    data: { status: "CANCELED", canceledAt: now },
  });

  logger.info(
    {
      canceled: canceled.count,
      markedPastDue: markedPastDue.count,
      trialsExpired: trialsExpired.count,
      abandoned: abandoned.count,
    },
    "Subscription renewals processed",
  );

  return {
    canceled: canceled.count,
    markedPastDue: markedPastDue.count,
    trialsExpired: trialsExpired.count,
    abandoned: abandoned.count,
  };
}
