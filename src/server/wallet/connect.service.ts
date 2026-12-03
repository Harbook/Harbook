import Stripe from "stripe";
import { prisma } from "@/server/database/prisma";
import { forbidden, serviceUnavailable } from "@/server/core/errors";
import { createLogger } from "@/server/core/logger";
import { getPlatformSettings } from "@/server/payments/settings.service";
import { decryptCredentials } from "@/server/payments/credentials.crypto";
import { absoluteUrl } from "@/lib/utils";
import type { StripeCredentials } from "@/server/payments/adapters/stripe.adapter";

const logger = createLogger("wallet:connect");

export interface ConnectStatus {
  connected: boolean;
  accountId: string | null;
  status: string;
  payoutsEnabled: boolean;
  chargesEnabled: boolean;
  defaultCurrencyCode: string;
  disabledReason: string | null;
}

async function findStripePayoutGateway(): Promise<{
  key: string;
  credentials: StripeCredentials;
} | null> {
  const settings = await getPlatformSettings();

  let gateway = null;
  if (settings.defaultGatewayKey) {
    const candidate = await prisma.paymentGateway.findUnique({
      where: { key: settings.defaultGatewayKey },
    });
    if (candidate?.adapter === "stripe" && candidate.isEnabled && candidate.credentialsEncrypted) {
      gateway = candidate;
    }
  }

  if (!gateway) {
    gateway = await prisma.paymentGateway.findFirst({
      where: {
        adapter: "stripe",
        isEnabled: true,
        supportsPayouts: true,
        credentialsEncrypted: { not: null },
      },
      orderBy: { sortOrder: "asc" },
    });
  }

  if (!gateway?.credentialsEncrypted) return null;
  return {
    key: gateway.key,
    credentials: decryptCredentials<StripeCredentials>(gateway.credentialsEncrypted),
  };
}

export async function getConnectStatus(userId: string): Promise<ConnectStatus> {
  const account = await prisma.sellerAccount.findUnique({ where: { userId } });
  if (!account) {
    return {
      connected: false,
      accountId: null,
      status: "NOT_CONNECTED",
      payoutsEnabled: false,
      chargesEnabled: false,
      defaultCurrencyCode: "USD",
      disabledReason: null,
    };
  }

  return {
    connected: Boolean(account.stripeAccountId),
    accountId: account.stripeAccountId,
    status: account.connectStatus,
    payoutsEnabled: account.payoutsEnabled,
    chargesEnabled: account.chargesEnabled,
    defaultCurrencyCode: account.defaultCurrencyCode,
    disabledReason: null,
  };
}

export async function refreshConnectStatus(userId: string): Promise<ConnectStatus> {
  const account = await prisma.sellerAccount.findUnique({ where: { userId } });
  if (!account?.stripeAccountId) return getConnectStatus(userId);

  const gateway = await findStripePayoutGateway();
  if (!gateway) return getConnectStatus(userId);

  try {
    const stripe = new Stripe(gateway.credentials.secretKey);
    const remote = await stripe.accounts.retrieve(account.stripeAccountId);

    const status =
      remote.payouts_enabled && remote.charges_enabled
        ? "ACTIVE"
        : remote.requirements?.disabled_reason
          ? "RESTRICTED"
          : "PENDING";

    const updated = await prisma.sellerAccount.update({
      where: { userId },
      data: {
        connectStatus: status,
        payoutsEnabled: remote.payouts_enabled ?? false,
        chargesEnabled: remote.charges_enabled ?? false,
      },
    });

    return {
      connected: true,
      accountId: updated.stripeAccountId,
      status: updated.connectStatus,
      payoutsEnabled: updated.payoutsEnabled,
      chargesEnabled: updated.chargesEnabled,
      defaultCurrencyCode: updated.defaultCurrencyCode,
      disabledReason: remote.requirements?.disabled_reason ?? null,
    };
  } catch (error) {
    logger.warn({ err: error, userId }, "Could not refresh Connect status");
    return getConnectStatus(userId);
  }
}

export async function startConnectOnboarding(
  userId: string,
  input: { country?: string; locale?: string },
): Promise<{ url: string; accountId: string }> {
  const settings = await getPlatformSettings();
  if (!settings.sellerOnboardingEnabled) {
    throw forbidden("Seller onboarding is currently disabled by the platform.");
  }

  const gateway = await findStripePayoutGateway();
  if (!gateway) {
    throw serviceUnavailable(
      "No Stripe payout gateway is configured. Add one in Admin → Payment gateways.",
    );
  }

  const stripe = new Stripe(gateway.credentials.secretKey);
  const existing = await prisma.sellerAccount.findUnique({ where: { userId } });
  let accountId = existing?.stripeAccountId ?? null;

  if (!accountId) {
    const account = await stripe.accounts.create({
      type: "express",
      country: (input.country ?? "US").toUpperCase(),
      business_type: "individual",
      capabilities: {
        card_payments: { requested: true },
        transfers: { requested: true },
      },
      metadata: { userId, platform: "Harbook" },
    });
    accountId = account.id;
  }

  const locale = input.locale ?? "en";
  const link = await stripe.accountLinks.create({
    account: accountId,
    type: "account_onboarding",
    refresh_url: absoluteUrl(`/${locale}/wallet/connect?refresh=1`),
    return_url: absoluteUrl(`/${locale}/wallet/connect?return=1`),
  });

  await prisma.sellerAccount.upsert({
    where: { userId },
    update: { stripeAccountId: accountId, connectStatus: "PENDING" },
    create: {
      userId,
      stripeAccountId: accountId,
      connectStatus: "PENDING",
      defaultCurrencyCode: "USD",
    },
  });

  logger.info({ userId, accountId }, "Connect onboarding started");
  return { url: link.url, accountId };
}
