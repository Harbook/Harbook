import Stripe from "stripe";
import { serviceUnavailable, badRequest } from "@/server/core/errors";
import { createLogger } from "@/server/core/logger";
import type {
  CheckoutRequest,
  CheckoutResponse,
  OnboardingRequest,
  OnboardingResponse,
  PaymentGatewayAdapter,
  PayoutAccountStatus,
  PayoutRequest,
  PayoutResponse,
  RefundRequest,
  RefundResponse,
  WebhookContext,
  WebhookResult,
} from "./types";

const logger = createLogger("adapter:stripe");

export interface StripeCredentials {
  secretKey: string;
  webhookSecret?: string;
  connectWebhookSecret?: string;
  apiVersion?: string;
  /** Express account country fallback when the seller does not pick one. */
  connectCountry?: string;
}

export interface StripePublicConfig {
  publishableKey?: string;
}

function buildClient(credentials: StripeCredentials): Stripe {
  if (!credentials.secretKey) throw serviceUnavailable("Stripe secret key is missing");
  const version = (credentials.apiVersion ?? "2025-01-27.acacia") as Stripe.LatestApiVersion;
  return new Stripe(credentials.secretKey, { apiVersion: version });
}

function idOf(value: string | { id: string } | null | undefined): string | null {
  if (!value) return null;
  return typeof value === "string" ? value : value.id;
}

/**
 * Reads the paid period end from the provider subscription. Some API versions
 * expose it on the item instead of the subscription, so both are checked and a
 * missing value simply falls back to the platform's own period calculation.
 */
async function readPeriodEnd(stripe: Stripe, subscriptionId: string): Promise<string | undefined> {
  try {
    const remote = await stripe.subscriptions.retrieve(subscriptionId);
    const direct = (remote as unknown as { current_period_end?: number }).current_period_end;
    const item = remote.items?.data?.[0] as unknown as { current_period_end?: number } | undefined;
    const seconds = direct ?? item?.current_period_end;
    return typeof seconds === "number" ? new Date(seconds * 1000).toISOString() : undefined;
  } catch (error) {
    logger.warn({ err: error, subscriptionId }, "Could not read provider period end");
    return undefined;
  }
}

async function readCancelFlag(
  stripe: Stripe,
  subscriptionId: string,
): Promise<boolean | undefined> {
  try {
    const remote = await stripe.subscriptions.retrieve(subscriptionId);
    return remote.cancel_at_period_end ?? undefined;
  } catch {
    return undefined;
  }
}

export const stripeAdapter: PaymentGatewayAdapter<StripeCredentials> = {
  key: "stripe",
  name: "Stripe",
  capabilities: {
    payments: true,
    payouts: true,
    subscriptions: true,
    credentialFields: [
      {
        key: "secretKey",
        label: "Secret key (sk_live_... / sk_test_...)",
        secret: true,
        required: true,
      },
      {
        key: "webhookSecret",
        label: "Webhook signing secret (whsec_...)",
        secret: true,
        required: false,
        hint: "Required for checkout/purchase webhooks",
      },
      {
        key: "connectWebhookSecret",
        label: "Connect webhook secret",
        secret: true,
        required: false,
        hint: "Required for seller onboarding webhooks",
      },
      {
        key: "apiVersion",
        label: "API version override",
        secret: false,
        required: false,
        hint: "Leave empty for the default",
      },
      {
        key: "connectCountry",
        label: "Default Connect country",
        secret: false,
        required: false,
        hint: "Two-letter code, e.g. US or EG",
      },
    ],
    publicConfigFields: [
      {
        key: "publishableKey",
        label: "Publishable key (pk_live_... / pk_test_...)",
        hint: "Exposed to the browser",
      },
    ],
  },

  async createCheckout(credentials, request: CheckoutRequest): Promise<CheckoutResponse> {
    const stripe = buildClient(credentials);
    const recurring = request.mode === "subscription";
    const currency = request.currencyCode.toLowerCase();

    const session = await stripe.checkout.sessions.create({
      mode: recurring ? "subscription" : "payment",
      payment_method_types: ["card"],
      customer_email: request.customerEmail,
      line_items: [
        {
          price_data: {
            currency,
            unit_amount: request.amountCents,
            product_data: {
              name:
                request.metadata.productTitle ??
                request.metadata.planName ??
                request.metadata.planKey ??
                "Purchase",
            },
            // Inline recurring price: admins never have to pre-create Stripe
            // prices, so a plan price row is enough to start billing.
            ...(recurring
              ? { recurring: { interval: request.interval === "YEAR" ? "year" : "month" } }
              : {}),
          },
          quantity: 1,
        },
      ],
      metadata: request.metadata,
      // Carry our ids and the trial onto the provider subscription so renewals
      // resolve even when the invoice payload omits session metadata.
      ...(recurring
        ? {
            subscription_data: {
              metadata: request.metadata,
              ...(request.trialPeriodDays ? { trial_period_days: request.trialPeriodDays } : {}),
            },
          }
        : {}),
      success_url: request.successUrl,
      cancel_url: request.cancelUrl,
      expires_at: Math.floor(Date.now() / 1000) + 1800,
    });

    if (!session.url || !session.id) {
      throw serviceUnavailable("Stripe did not return a checkout URL");
    }

    return {
      sessionId: session.id,
      redirectUrl: session.url,
      providerReference: recurring
        ? (idOf(session.subscription as string | { id: string } | null) ?? session.id)
        : (idOf(session.payment_intent as string | { id: string } | null) ?? session.id),
    };
  },

  async refund(credentials, request: RefundRequest): Promise<RefundResponse> {
    const stripe = buildClient(credentials);
    const refund = await stripe.refunds.create({
      payment_intent: request.providerReference,
      amount: request.amountCents,
      reason: (request.reason ?? "requested_by_customer") as Stripe.RefundCreateParams.Reason,
    });
    return {
      refundId: refund.id,
      status: (refund.status ?? "pending") as RefundResponse["status"],
      amountCents: refund.amount,
    };
  },

  /**
   * Transfer funds to a connected seller account. The payout id is used as the
   * idempotency key, so a retried cron run can never pay the same payout twice.
   */
  async createPayout(credentials, request: PayoutRequest): Promise<PayoutResponse> {
    const stripe = buildClient(credentials);
    const transfer = await stripe.transfers.create(
      {
        amount: request.amountCents,
        currency: request.currencyCode.toLowerCase(),
        destination: request.destinationAccountId,
        metadata: request.metadata,
      },
      { idempotencyKey: request.reference },
    );
    return { transferId: transfer.id, status: "succeeded" };
  },

  async createPayoutAccount(credentials, request: OnboardingRequest): Promise<OnboardingResponse> {
    const stripe = buildClient(credentials);
    let accountId = request.existingAccountId ?? null;

    if (!accountId) {
      const account = await stripe.accounts.create({
        type: "express",
        country: (request.country ?? credentials.connectCountry ?? "US").toUpperCase(),
        business_type: "individual",
        ...(request.email ? { email: request.email } : {}),
        capabilities: {
          card_payments: { requested: true },
          transfers: { requested: true },
        },
        metadata: { userId: request.userId },
      });
      accountId = account.id;
    }

    const link = await stripe.accountLinks.create({
      account: accountId,
      type: "account_onboarding",
      refresh_url: request.refreshUrl,
      return_url: request.returnUrl,
    });

    return { accountId, url: link.url };
  },

  async getPayoutAccount(credentials, accountId: string): Promise<PayoutAccountStatus> {
    const stripe = buildClient(credentials);
    const remote = await stripe.accounts.retrieve(accountId);
    const payoutsEnabled = remote.payouts_enabled ?? false;
    const chargesEnabled = remote.charges_enabled ?? false;
    const disabledReason = remote.requirements?.disabled_reason ?? null;

    return {
      accountId: remote.id,
      status:
        payoutsEnabled && chargesEnabled ? "ACTIVE" : disabledReason ? "RESTRICTED" : "PENDING",
      payoutsEnabled,
      chargesEnabled,
      disabledReason,
    };
  },

  async handleWebhook(credentials, ctx: WebhookContext): Promise<WebhookResult> {
    const stripe = buildClient(credentials);
    let event: Stripe.Event;

    if (ctx.trusted) {
      // Admin replay of an event that was already verified on first delivery.
      event = JSON.parse(ctx.rawBody) as Stripe.Event;
    } else {
      if (!credentials.webhookSecret) {
        throw badRequest("Stripe webhook secret is not configured for this gateway");
      }
      if (!ctx.signature) {
        throw badRequest("Missing Stripe-Signature header");
      }
      try {
        event = stripe.webhooks.constructEvent(
          ctx.rawBody,
          ctx.signature,
          credentials.webhookSecret,
        );
      } catch (error) {
        logger.warn({ err: error }, "Stripe webhook signature verification failed");
        throw badRequest("Invalid Stripe webhook signature");
      }
    }

    const metadata = (event.data.object as { metadata?: Record<string, string> }).metadata ?? {};
    const orderId = metadata.orderId;

    switch (event.type) {
      case "checkout.session.completed": {
        const session = event.data.object as Stripe.Checkout.Session;

        // Subscription checkout: activate the plan, not an order.
        if (session.mode === "subscription") {
          const providerSubscriptionId = idOf(
            session.subscription as string | { id: string } | null,
          );
          if (!session.metadata?.subscriptionId && !providerSubscriptionId) {
            return { eventId: event.id, type: event.type };
          }
          return {
            eventId: event.id,
            type: event.type,
            action: {
              kind: "subscription_active",
              subscriptionId: session.metadata?.subscriptionId,
              providerSubscriptionId: providerSubscriptionId ?? undefined,
              providerReference:
                idOf(session.payment_intent as string | { id: string } | null) ?? session.id,
              periodEnd: providerSubscriptionId
                ? await readPeriodEnd(stripe, providerSubscriptionId)
                : undefined,
              amountCents: session.amount_total ?? 0,
              currencyCode: session.currency?.toUpperCase(),
            },
          };
        }

        if (session.payment_status !== "paid" || !orderId) {
          return { eventId: event.id, type: event.type };
        }
        return {
          eventId: event.id,
          type: event.type,
          action: {
            kind: "payment_succeeded",
            orderId,
            amountCents: session.amount_total ?? 0,
            currencyCode: session.currency?.toUpperCase(),
          },
        };
      }

      // Recurring renewals: resolve our subscription by the stored provider id.
      case "invoice.payment_succeeded":
      case "invoice.paid": {
        const invoice = event.data.object as Stripe.Invoice;
        const providerSubscriptionId = idOf(
          (invoice as unknown as { subscription?: string | { id: string } | null }).subscription,
        );
        if (!providerSubscriptionId) return { eventId: event.id, type: event.type };
        return {
          eventId: event.id,
          type: event.type,
          action: {
            kind: "subscription_active",
            providerSubscriptionId,
            // Invoice id is unique per billing cycle: a natural idempotency key.
            providerReference: invoice.id ?? event.id,
            periodEnd: await readPeriodEnd(stripe, providerSubscriptionId),
            amountCents: invoice.amount_paid ?? 0,
            currencyCode: invoice.currency?.toUpperCase(),
          },
        };
      }

      case "customer.subscription.updated": {
        const remote = event.data.object as Stripe.Subscription;
        return {
          eventId: event.id,
          type: event.type,
          action: {
            kind: "subscription_active",
            subscriptionId: remote.metadata?.subscriptionId,
            providerSubscriptionId: remote.id,
            periodEnd: await readPeriodEnd(stripe, remote.id),
            cancelAtPeriodEnd: await readCancelFlag(stripe, remote.id),
          },
        };
      }

      case "customer.subscription.deleted": {
        const remote = event.data.object as Stripe.Subscription;
        return {
          eventId: event.id,
          type: event.type,
          action: {
            kind: "subscription_canceled",
            subscriptionId: remote.metadata?.subscriptionId,
            providerSubscriptionId: remote.id,
          },
        };
      }

      case "payment_intent.succeeded": {
        const pi = event.data.object as Stripe.PaymentIntent;
        const oid = pi.metadata?.orderId ?? orderId;
        if (!oid) return { eventId: event.id, type: event.type };
        return {
          eventId: event.id,
          type: event.type,
          action: {
            kind: "payment_succeeded",
            orderId: oid,
            amountCents: pi.amount,
            currencyCode: pi.currency?.toUpperCase(),
          },
        };
      }

      case "payment_intent.payment_failed": {
        const pi = event.data.object as Stripe.PaymentIntent;
        const oid = pi.metadata?.orderId ?? orderId;
        if (!oid) return { eventId: event.id, type: event.type };
        return {
          eventId: event.id,
          type: event.type,
          action: { kind: "payment_failed", orderId: oid },
        };
      }

      case "charge.refunded": {
        const charge = event.data.object as Stripe.Charge;
        const oid = charge.metadata?.orderId ?? orderId;
        const refunded = Array.isArray(charge.refunds?.data)
          ? charge.refunds.data.reduce((total, refund) => total + (refund.amount ?? 0), 0)
          : 0;
        if (!oid) return { eventId: event.id, type: event.type };
        return {
          eventId: event.id,
          type: event.type,
          action: {
            kind: "refunded",
            orderId: oid,
            refundAmountCents: refunded,
            currencyCode: charge.currency?.toUpperCase(),
          },
        };
      }

      default:
        return { eventId: event.id, type: event.type, action: { kind: "unknown" } };
    }
  },

  async validateCredentials(credentials: StripeCredentials): Promise<void> {
    if (!credentials.secretKey || !/^sk_(live|test)_/.test(credentials.secretKey)) {
      throw badRequest("Stripe secret key must start with sk_live_ or sk_test_", {
        field: "secretKey",
      });
    }
  },
};
