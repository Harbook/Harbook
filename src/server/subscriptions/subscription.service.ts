import { prisma } from "@/server/database/prisma";
import { badRequest, forbidden, notFound } from "@/server/core/errors";
import { getPagination, paginatedResult } from "@/server/core/pagination";
import { createLogger } from "@/server/core/logger";
import { resolveActiveGateway } from "@/server/payments/gateway.service";
import { absoluteUrl } from "@/lib/utils";
import type { Paginated, PaginationQuery } from "@/types/api.types";

const logger = createLogger("subscription-service");

export interface SubscriptionView {
  id: string;
  userId: string;
  planId: string;
  planKey: string;
  planName: string;
  status: string;
  interval: "MONTH" | "YEAR";
  currencyCode: string;
  currentPeriodStart: string | null;
  currentPeriodEnd: string | null;
  cancelAtPeriodEnd: boolean;
  trialEndsAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CurrentSubscriptionView extends SubscriptionView {
  features: string[];
  limits: {
    aiMonthlyRequests: number;
    aiMonthlyTokens: number;
    maxBooks: number;
    maxDrafts: number;
    platformFeeBps: number;
  };
}

export interface SubscribeInput {
  planId: string;
  interval: "MONTH" | "YEAR";
  currencyCode: string;
  locale?: string;
}

export interface CheckoutForSubscription {
  subscriptionId: string;
  gatewayKey: string;
  redirectUrl: string;
  providerReference: string;
  amountCents: number;
  currencyCode: string;
}

const SUB_SELECT = {
  id: true,
  userId: true,
  planId: true,
  status: true,
  interval: true,
  currencyCode: true,
  currentPeriodStart: true,
  currentPeriodEnd: true,
  cancelAtPeriodEnd: true,
  trialEndsAt: true,
  createdAt: true,
  updatedAt: true,
  plan: { select: { key: true, name: true } },
} as const;

function mapSubscription(row: {
  id: string;
  userId: string;
  planId: string;
  status: string;
  interval: "MONTH" | "YEAR";
  currencyCode: string;
  currentPeriodStart: Date | null;
  currentPeriodEnd: Date | null;
  cancelAtPeriodEnd: boolean;
  trialEndsAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  plan: { key: string; name: string };
}): SubscriptionView {
  return {
    id: row.id,
    userId: row.userId,
    planId: row.planId,
    planKey: row.plan.key,
    planName: row.plan.name,
    status: row.status,
    interval: row.interval,
    currencyCode: row.currencyCode,
    currentPeriodStart: row.currentPeriodStart?.toISOString() ?? null,
    currentPeriodEnd: row.currentPeriodEnd?.toISOString() ?? null,
    cancelAtPeriodEnd: row.cancelAtPeriodEnd,
    trialEndsAt: row.trialEndsAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function getCurrentSubscription(
  userId: string,
): Promise<CurrentSubscriptionView | null> {
  const row = await prisma.subscription.findFirst({
    where: {
      userId,
      status: { in: ["ACTIVE", "TRIALING"] },
      OR: [{ currentPeriodEnd: null }, { currentPeriodEnd: { gt: new Date() } }],
    },
    orderBy: { createdAt: "desc" },
    include: {
      plan: {
        select: {
          key: true,
          name: true,
          features: true,
          aiMonthlyRequests: true,
          aiMonthlyTokens: true,
          maxBooks: true,
          maxDrafts: true,
          platformFeeBps: true,
        },
      },
    },
  });
  if (!row) return null;

  const base = mapSubscription(row);
  const features = Array.isArray(row.plan.features) ? (row.plan.features as string[]) : [];
  return {
    ...base,
    features,
    limits: {
      aiMonthlyRequests: row.plan.aiMonthlyRequests,
      aiMonthlyTokens: row.plan.aiMonthlyTokens,
      maxBooks: row.plan.maxBooks,
      maxDrafts: row.plan.maxDrafts,
      platformFeeBps: row.plan.platformFeeBps,
    },
  };
}

export async function listMySubscriptions(
  userId: string,
  query: PaginationQuery,
): Promise<Paginated<SubscriptionView>> {
  const { page, pageSize, skip, take } = getPagination(query);
  const [rows, total] = await Promise.all([
    prisma.subscription.findMany({
      where: { userId },
      skip,
      take,
      orderBy: { createdAt: "desc" },
      select: SUB_SELECT,
    }),
    prisma.subscription.count({ where: { userId } }),
  ]);
  return paginatedResult(rows.map(mapSubscription), total, page, pageSize);
}

/**
 * Initiate a subscription checkout. Creates a PENDING subscription record,
 * then redirects to the active payment gateway.
 *
 * Webhook handler activates the subscription on payment_succeeded.
 */
export async function subscribe(
  userId: string,
  input: SubscribeInput,
): Promise<CheckoutForSubscription> {
  const plan = await prisma.plan.findUnique({
    where: { id: input.planId },
    include: { prices: true },
  });
  if (!plan || !plan.isActive) throw notFound("Plan not found");

  const price = plan.prices.find(
    (p) => p.currencyCode === input.currencyCode && p.interval === input.interval && p.isActive,
  );
  if (!price)
    throw badRequest("No price found for this plan/interval/currency", { field: "planId" });

  // Cancel any existing active subscription at period end.
  await prisma.subscription.updateMany({
    where: {
      userId,
      status: { in: ["ACTIVE", "TRIALING"] },
      cancelAtPeriodEnd: false,
    },
    data: { cancelAtPeriodEnd: true },
  });

  const currentPeriodStart = new Date();
  const currentPeriodEnd = new Date(
    currentPeriodStart.getTime() + (input.interval === "MONTH" ? 30 : 365) * 86_400_000,
  );

  const subscription = await prisma.subscription.create({
    data: {
      userId,
      planId: plan.id,
      status: plan.trialDays > 0 ? "TRIALING" : "INCOMPLETE",
      interval: input.interval,
      currencyCode: input.currencyCode,
      currentPeriodStart,
      currentPeriodEnd:
        plan.trialDays > 0
          ? new Date(currentPeriodStart.getTime() + plan.trialDays * 86_400_000)
          : currentPeriodEnd,
      trialEndsAt:
        plan.trialDays > 0
          ? new Date(currentPeriodStart.getTime() + plan.trialDays * 86_400_000)
          : null,
    },
  });

  const { gateway, credentials, adapter } = await resolveActiveGateway();

  const successUrl = absoluteUrl(
    `/${input.locale ?? "en"}/subscriptions/success?subscription=${subscription.id}`,
  );
  const cancelUrl = absoluteUrl(`/${input.locale ?? "en"}/subscriptions?cancel=${subscription.id}`);

  const checkout = await adapter.createCheckout(credentials, {
    amountCents: price.amountCents,
    currencyCode: price.currencyCode,
    metadata: {
      subscriptionId: subscription.id,
      planId: plan.id,
      planKey: plan.key,
      interval: input.interval,
      userId,
    },
    successUrl,
    cancelUrl,
    publicConfig: (gateway.publicConfig ?? {}) as Record<string, unknown>,
  });

  logger.info(
    { subscriptionId: subscription.id, planKey: plan.key, interval: input.interval },
    "Subscription checkout initiated",
  );

  return {
    subscriptionId: subscription.id,
    gatewayKey: gateway.key,
    redirectUrl: checkout.redirectUrl,
    providerReference: checkout.providerReference,
    amountCents: price.amountCents,
    currencyCode: price.currencyCode,
  };
}

export async function cancelSubscription(
  subscriptionId: string,
  userId: string,
  immediately = false,
): Promise<SubscriptionView> {
  const row = await prisma.subscription.findUnique({
    where: { id: subscriptionId },
    select: SUB_SELECT,
  });
  if (!row) throw notFound("Subscription not found");
  if (row.userId !== userId) throw forbidden();

  if (immediately) {
    const updated = await prisma.subscription.update({
      where: { id: subscriptionId },
      data: { status: "CANCELED", canceledAt: new Date(), cancelAtPeriodEnd: true },
      select: SUB_SELECT,
    });
    logger.info({ subscriptionId }, "Subscription canceled immediately");
    return mapSubscription(updated);
  }

  const updated = await prisma.subscription.update({
    where: { id: subscriptionId },
    data: { cancelAtPeriodEnd: true },
    select: SUB_SELECT,
  });
  logger.info({ subscriptionId }, "Subscription set to cancel at period end");
  return mapSubscription(updated);
}

/**
 * Called from the webhook handler when a subscription payment succeeds.
 * Activates the subscription and grants subscriber entitlements.
 */
export async function activateSubscriptionFromPayment(
  subscriptionId: string,
  paymentReference: string | null,
): Promise<void> {
  const sub = await prisma.subscription.findUnique({ where: { id: subscriptionId } });
  if (!sub) return;
  if (sub.status === "ACTIVE" || sub.status === "TRIALING") return;

  const now = new Date();
  const end =
    sub.currentPeriodEnd && sub.currentPeriodEnd.getTime() > now.getTime()
      ? sub.currentPeriodEnd
      : new Date(now.getTime() + (sub.interval === "MONTH" ? 30 : 365) * 86_400_000);

  await prisma.subscription.update({
    where: { id: subscriptionId },
    data: {
      status: sub.trialEndsAt && sub.trialEndsAt.getTime() > now.getTime() ? "TRIALING" : "ACTIVE",
      stripeSubscriptionId: paymentReference,
      currentPeriodStart: now,
      currentPeriodEnd: end,
      cancelAtPeriodEnd: false,
    },
  });

  logger.info({ subscriptionId, status: sub.status }, "Subscription activated from payment");
}
