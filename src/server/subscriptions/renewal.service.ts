import { prisma } from "@/server/database/prisma";
import { createLogger } from "@/server/core/logger";

const logger = createLogger("renewal-service");

/**
 * Cron job: cancels subscriptions whose current period has ended with
 * cancelAtPeriodEnd=true, and marks past-due active subscriptions as UNPAID
 * if they miss their renewal window (for manual/non-Stripe renewals).
 *
 * Stripe-managed subscriptions are renewed by Stripe itself via webhooks;
 * this job covers manual gateways and the cancel-at-period-end flow.
 */
export async function processSubscriptionRenewals(): Promise<{
  canceled: number;
  markedUnpaid: number;
}> {
  const now = new Date();

  // 1. Cancel subscriptions at period end.
  const canceled = await prisma.subscription.updateMany({
    where: {
      status: { in: ["ACTIVE", "TRIALING"] },
      cancelAtPeriodEnd: true,
      currentPeriodEnd: { lt: now },
    },
    data: { status: "CANCELED", canceledAt: now },
  });

  // 2. Mark overdue active subscriptions UNPAID.
  const graceMs = 3 * 86_400_000; // 3 days grace
  const markedUnpaid = await prisma.subscription.updateMany({
    where: {
      status: "ACTIVE",
      cancelAtPeriodEnd: false,
      currentPeriodEnd: { lt: new Date(now.getTime() - graceMs) },
    },
    data: { status: "PAST_DUE" },
  });

  logger.info(
    { canceled: canceled.count, markedUnpaid: markedUnpaid.count },
    "Subscription renewals processed",
  );

  return { canceled: canceled.count, markedUnpaid: markedUnpaid.count };
}
