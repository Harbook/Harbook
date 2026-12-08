import { prisma } from "@/server/database/prisma";
import { forbidden, serviceUnavailable } from "@/server/core/errors";
import { createLogger } from "@/server/core/logger";
import { getPlatformSettings } from "@/server/payments/settings.service";
import { decryptCredentials } from "@/server/payments/credentials.crypto";
import { getAdapter } from "@/server/payments/gateway-registry";
import { absoluteUrl } from "@/lib/utils";

const logger = createLogger("wallet:connect");

export interface PayoutProvider {
  key: string;
  name: string;
  logoUrl: string | null;
  mode: string;
  isDefault: boolean;
}

export interface ConnectStatus {
  connected: boolean;
  accountId: string | null;
  status: string;
  payoutsEnabled: boolean;
  chargesEnabled: boolean;
  defaultCurrencyCode: string;
  disabledReason: string | null;
  /** Payout provider the admin configured, when one is available. */
  provider: PayoutProvider | null;
}

/**
 * Resolve the gateway used for seller onboarding and payouts.
 *
 * Preference: the platform default gateway, then any enabled gateway that
 * declares payout support, has credentials, and whose adapter implements
 * account onboarding. The adapter is never hardcoded — whatever the admin
 * configured in the dashboard is what runs.
 *
 * NOTE: SellerAccount.stripeAccountId is the generic provider account id
 * column; it stores a Stripe `acct_...`, a Paymob sub-account, or any other
 * provider identifier.
 */
async function resolvePayoutGateway() {
  const settings = await getPlatformSettings();

  const consider = (row: {
    key: string;
    name: string;
    logoUrl: string | null;
    mode: string;
    adapter: string;
    isEnabled: boolean;
    supportsPayouts: boolean;
    credentialsEncrypted: string | null;
  }) => {
    if (!row.isEnabled || !row.supportsPayouts || !row.credentialsEncrypted) return null;
    const adapter = getAdapter(row.adapter);
    if (!adapter?.createPayoutAccount) return null;
    return {
      key: row.key,
      name: row.name,
      logoUrl: row.logoUrl,
      mode: row.mode,
      isDefault: row.key === settings.defaultGatewayKey,
      adapter,
      credentials: decryptCredentials<Record<string, unknown>>(row.credentialsEncrypted),
    };
  };

  if (settings.defaultGatewayKey) {
    const preferred = await prisma.paymentGateway.findUnique({
      where: { key: settings.defaultGatewayKey },
    });
    if (preferred) {
      const resolved = consider(preferred);
      if (resolved) return resolved;
    }
  }

  const candidates = await prisma.paymentGateway.findMany({
    where: { isEnabled: true, supportsPayouts: true, credentialsEncrypted: { not: null } },
    orderBy: { sortOrder: "asc" },
  });
  for (const candidate of candidates) {
    const resolved = consider(candidate);
    if (resolved) return resolved;
  }

  return null;
}

/** Enabled payout providers, shown to sellers so they know their options. */
export async function listPayoutProviders(): Promise<PayoutProvider[]> {
  const settings = await getPlatformSettings();
  const rows = await prisma.paymentGateway.findMany({
    where: { isEnabled: true, supportsPayouts: true },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    select: { key: true, name: true, logoUrl: true, mode: true, credentialsEncrypted: true },
  });

  return rows.map((row) => ({
    key: row.key,
    name: row.name,
    logoUrl: row.logoUrl,
    mode: row.mode,
    isDefault: row.key === settings.defaultGatewayKey,
    // Credentials are never exposed; only readiness is.
    ...{ hasCredentials: row.credentialsEncrypted !== null },
  })) as PayoutProvider[];
}

export async function getConnectStatus(userId: string): Promise<ConnectStatus> {
  const gateway = await resolvePayoutGateway();
  const provider: PayoutProvider | null = gateway
    ? {
        key: gateway.key,
        name: gateway.name,
        logoUrl: gateway.logoUrl,
        mode: gateway.mode,
        isDefault: gateway.isDefault,
      }
    : null;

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
      provider,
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
    provider,
  };
}

export async function refreshConnectStatus(userId: string): Promise<ConnectStatus> {
  const account = await prisma.sellerAccount.findUnique({ where: { userId } });
  if (!account?.stripeAccountId) return getConnectStatus(userId);

  const gateway = await resolvePayoutGateway();
  if (!gateway?.adapter.getPayoutAccount) return getConnectStatus(userId);

  try {
    const remote = await gateway.adapter.getPayoutAccount(
      gateway.credentials,
      account.stripeAccountId,
    );

    const updated = await prisma.sellerAccount.update({
      where: { userId },
      data: {
        connectStatus: remote.status,
        payoutsEnabled: remote.payoutsEnabled,
        chargesEnabled: remote.chargesEnabled,
      },
    });

    return {
      connected: true,
      accountId: updated.stripeAccountId,
      status: updated.connectStatus,
      payoutsEnabled: updated.payoutsEnabled,
      chargesEnabled: updated.chargesEnabled,
      defaultCurrencyCode: updated.defaultCurrencyCode,
      disabledReason: remote.disabledReason,
      provider: {
        key: gateway.key,
        name: gateway.name,
        logoUrl: gateway.logoUrl,
        mode: gateway.mode,
        isDefault: gateway.isDefault,
      },
    };
  } catch (error) {
    logger.warn(
      { err: error, userId, gateway: gateway.key },
      "Could not refresh payout account status",
    );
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

  const gateway = await resolvePayoutGateway();
  if (!gateway?.adapter.createPayoutAccount) {
    throw serviceUnavailable(
      "No payout provider is configured. Ask an admin to enable one in Admin -> Payment gateways.",
    );
  }

  const existing = await prisma.sellerAccount.findUnique({ where: { userId } });
  const buyer = await prisma.user.findUnique({ where: { id: userId }, select: { email: true } });
  const locale = input.locale ?? "en";

  const onboarding = await gateway.adapter.createPayoutAccount(gateway.credentials, {
    userId,
    email: buyer?.email,
    country: input.country,
    existingAccountId: existing?.stripeAccountId ?? null,
    refreshUrl: absoluteUrl(`/${locale}/wallet/connect?refresh=1`),
    returnUrl: absoluteUrl(`/${locale}/wallet/connect?return=1`),
  });

  await prisma.sellerAccount.upsert({
    where: { userId },
    update: { stripeAccountId: onboarding.accountId, connectStatus: "PENDING" },
    create: {
      userId,
      stripeAccountId: onboarding.accountId,
      connectStatus: "PENDING",
      defaultCurrencyCode: "USD",
    },
  });

  logger.info(
    { userId, accountId: onboarding.accountId, gateway: gateway.key },
    "Payout onboarding started",
  );
  return { url: onboarding.url, accountId: onboarding.accountId };
}
