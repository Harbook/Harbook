import { prisma } from "@/server/database/prisma";
import { badRequest, forbidden, notFound } from "@/server/core/errors";
import { getPagination, paginatedResult } from "@/server/core/pagination";
import { createLogger } from "@/server/core/logger";
import { resolveActiveGateway } from "@/server/payments/gateway.service";
import { createTransaction } from "@/server/wallet/transaction.service";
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
  canceledAt: string | null;
  trialEndsAt: string | null;
  /** Provider subscription id (Stripe sub_...), set once payment is confirmed. */
  providerSubscriptionId: string | null;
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
  /** True when the provider bills recurringly; false = single period charge. */
  recurring: boolean;
}

/** Payload delivered by the webhook once a subscription payment succeeds. */
export interface ActivateSubscriptionInput {
  subscriptionId?: string | null;
  providerSubscriptionId?: string | null;
  providerReference?: string | null;
  periodEnd?: Date | null;
  cancelAtPeriodEnd?: boolean;
  amountCents?: number;
  currencyCode?: string;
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
  canceledAt: true,
  trialEndsAt: true,
  stripeSubscriptionId: true,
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
  canceledAt: Date | null;
  trialEndsAt: Date | null;
  stripeSubscriptionId: string | null;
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
    canceledAt: row.canceledAt?.toISOString() ?? null,
    trialEndsAt: row.trialEndsAt?.toISOString() ?? null,
    providerSubscriptionId: row.stripeSubscriptionId,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function periodEndFor(interval: "MONTH" | "YEAR", from: Date): Date {
  return new Date(from.getTime() + (interval === "MONTH" ? 30 : 365) * 86_400_000);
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

  const features = Array.isArray(row.plan.features) ? (row.plan.features as string[]) : [];
  return {
    ...mapSubscription(row),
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
 * Start a subscription checkout.
 *
 * The record is always created INCOMPLETE: access is granted only when the
 * provider confirms payment through the webhook. Abandoning checkout therefore
 * costs the reader nothing and never touches their existing plan.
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

  const buyer = await prisma.user.findUnique({ where: { id: userId }, select: { email: true } });
  if (!buyer) throw notFound("User not found");

  // A trial is granted once per account, so repeating checkout cannot mint
  // unlimited free periods.
  const previousTrial = await prisma.subscription.findFirst({
    where: { userId, trialEndsAt: { not: null } },
    select: { id: true },
  });
  const trialDays = previousTrial ? 0 : plan.trialDays;

  const start = new Date();
  const trialEnd = trialDays > 0 ? new Date(start.getTime() + trialDays * 86_400_000) : null;

  const subscription = await prisma.subscription.create({
    data: {
      userId,
      planId: plan.id,
      status: "INCOMPLETE",
      interval: input.interval,
      currencyCode: input.currencyCode,
      currentPeriodStart: start,
      currentPeriodEnd: trialEnd ?? periodEndFor(input.interval, start),
      trialEndsAt: trialEnd,
    },
  });

  const { gateway, credentials, adapter } = await resolveActiveGateway();

  // Gateways without native recurring support bill a single period; the renewal
  // job marks the subscription past due when that period ends.
  const recurring = gateway.supportsSubscriptions && adapter.capabilities.subscriptions;

  const successUrl = absoluteUrl(
    `/${input.locale ?? "en"}/subscriptions/success?subscription=${subscription.id}`,
  );
  const cancelUrl = absoluteUrl(`/${input.locale ?? "en"}/subscriptions?cancel=${subscription.id}`);

  try {
    const checkout = await adapter.createCheckout(credentials, {
      amountCents: price.amountCents,
      currencyCode: price.currencyCode,
      customerEmail: buyer.email,
      mode: recurring ? "subscription" : "payment",
      interval: input.interval,
      trialPeriodDays: trialDays > 0 ? trialDays : undefined,
      metadata: {
        subscriptionId: subscription.id,
        planId: plan.id,
        planKey: plan.key,
        planName: plan.name,
        interval: input.interval,
        userId,
      },
      successUrl,
      cancelUrl,
      publicConfig: (gateway.publicConfig ?? {}) as Record<string, unknown>,
    });

    logger.info(
      {
        subscriptionId: subscription.id,
        planKey: plan.key,
        interval: input.interval,
        trialDays,
        recurring,
      },
      "Subscription checkout initiated",
    );

    return {
      subscriptionId: subscription.id,
      gatewayKey: gateway.key,
      redirectUrl: checkout.redirectUrl,
      providerReference: checkout.providerReference,
      amountCents: price.amountCents,
      currencyCode: price.currencyCode,
      recurring,
    };
  } catch (error) {
    // Do not leave an orphan INCOMPLETE row behind when the provider rejects
    // the session before the reader ever reaches checkout.
    await prisma.subscription.update({
      where: { id: subscription.id },
      data: { status: "CANCELED", canceledAt: new Date() },
    });
    throw error;
  }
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

  // Access continues until the period ends; the renewal job finalises it.
  const updated = await prisma.subscription.update({
    where: { id: subscriptionId },
    data: { cancelAtPeriodEnd: true },
    select: SUB_SELECT,
  });
  logger.info({ subscriptionId }, "Subscription set to cancel at period end");
  return mapSubscription(updated);
}

/**
 * Resolve a subscription from whichever identifier the provider echoed.
 * Renewals only carry the provider subscription id, because the checkout
 * metadata is not repeated on invoice events.
 */
async function resolveSubscription(input: {
  subscriptionId?: string | null;
  providerSubscriptionId?: string | null;
}) {
  if (input.subscriptionId) {
    const byId = await prisma.subscription.findUnique({ where: { id: input.subscriptionId } });
    if (byId) return byId;
  }
  if (input.providerSubscriptionId) {
    return prisma.subscription.findFirst({
      where: { stripeSubscriptionId: input.providerSubscriptionId },
      orderBy: { createdAt: "desc" },
    });
  }
  return null;
}

/**
 * Called by the webhook when a subscription payment succeeds (first charge or
 * renewal). Links the provider subscription, refreshes the paid period, records
 * the transaction, and only now supersedes the previous plan.
 */
export async function activateSubscriptionFromPayment(
  input: ActivateSubscriptionInput,
): Promise<void> {
  const sub = await resolveSubscription(input);
  if (!sub) {
    logger.warn({ input }, "Subscription activation skipped: no matching record");
    return;
  }

  const reference = input.providerReference ?? null;

  // Idempotency for renewals: each invoice/payment reference is processed once.
  if (reference) {
    const already = await prisma.transaction.findFirst({
      where: { type: "SUBSCRIPTION", stripePaymentIntentId: reference },
      select: { id: true },
    });
    if (already) {
      logger.debug({ reference }, "Subscription payment already applied");
      return;
    }
  }

  const now = new Date();
  const trialEnd = sub.trialEndsAt;
  const trialing = trialEnd !== null && trialEnd.getTime() > now.getTime();

  // Prefer the provider's period; fall back to the trial or our own interval.
  const end = trialing
    ? trialEnd
    : input.periodEnd && input.periodEnd.getTime() > now.getTime()
      ? input.periodEnd
      : periodEndFor(sub.interval, now);

  await prisma.subscription.update({
    where: { id: sub.id },
    data: {
      status: trialing ? "TRIALING" : "ACTIVE",
      ...(input.providerSubscriptionId
        ? { stripeSubscriptionId: input.providerSubscriptionId }
        : {}),
      currentPeriodStart: now,
      currentPeriodEnd: end,
      cancelAtPeriodEnd: input.cancelAtPeriodEnd ?? false,
      canceledAt: null,
    },
  });

  // Supersede the previous plan only after the new one is confirmed paid.
  await prisma.subscription.updateMany({
    where: {
      userId: sub.userId,
      id: { not: sub.id },
      status: { in: ["ACTIVE", "TRIALING"] },
      cancelAtPeriodEnd: false,
    },
    data: { cancelAtPeriodEnd: true },
  });

  await createTransaction({
    type: "SUBSCRIPTION",
    status: "SUCCEEDED",
    amountCents: input.amountCents ?? 0,
    currencyCode: input.currencyCode ?? sub.currencyCode,
    userId: sub.userId,
    stripePaymentIntentId: reference,
    description: `Subscription ${sub.id} (${sub.interval})`,
  }).catch((error) =>
    logger.warn(
      { err: error, subscriptionId: sub.id },
      "Could not record subscription transaction",
    ),
  );

  logger.info(
    { subscriptionId: sub.id, trialing, periodEnd: end.toISOString() },
    "Subscription activated from payment",
  );
}

/** Provider reported the subscription as deleted/canceled. */
export async function cancelSubscriptionFromProvider(input: {
  subscriptionId?: string | null;
  providerSubscriptionId?: string | null;
}): Promise<void> {
  const sub = await resolveSubscription(input);
  if (!sub) return;
  if (sub.status === "CANCELED") return;

  await prisma.subscription.update({
    where: { id: sub.id },
    data: { status: "CANCELED", canceledAt: new Date(), cancelAtPeriodEnd: true },
  });
  logger.info({ subscriptionId: sub.id }, "Subscription canceled by provider");
}
