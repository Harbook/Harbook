import { prisma } from "@/server/database/prisma";
import { badRequest, forbidden, notFound, serviceUnavailable } from "@/server/core/errors";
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
  isReady: boolean;
}

export interface ConnectStatus {
  connected: boolean;
  /** CHANGE (dynamic-gateways): provider-agnostic alias of the legacy column. */
  providerAccountId: string | null;
  /** Legacy column name — kept for existing clients. */
  accountId: string | null;
  status: string;
  payoutsEnabled: boolean;
  chargesEnabled: boolean;
  defaultCurrencyCode: string;
  disabledReason: string | null;
  /** Provider this seller is onboarded with, when one is available. */
  provider: PayoutProvider | null;
  /** Gateway key the seller explicitly chose; null = platform default. */
  selectedGatewayKey: string | null;
}

interface GatewayRow {
  key: string;
  name: string;
  logoUrl: string | null;
  mode: string;
  adapter: string;
  isEnabled: boolean;
  supportsPayouts: boolean;
  credentialsEncrypted: string | null;
}

/**
 * Resolve the payout gateway for a seller.
 *
 * Order: the seller's own choice, then the platform default, then any enabled
 * gateway that declares payout support and whose adapter can onboard accounts.
 * No provider is ever selected by name in code.
 *
 * CHANGE (dynamic-gateways): SellerAccount.stripeAccountId is the generic
 * provider account id column — it holds whatever reference the configured
 * adapter returned, not necessarily a Stripe id.
 */
async function resolvePayoutGateway(preferredKey?: string | null) {
  const settings = await getPlatformSettings();

  const consider = (row: GatewayRow, isReadyOnly = true) => {
    if (!row.isEnabled || !row.supportsPayouts) return null;
    if (isReadyOnly && !row.credentialsEncrypted) return null;
    const adapter = getAdapter(row.adapter);
    if (!adapter?.createPayoutAccount) return null;
    return {
      key: row.key,
      name: row.name,
      logoUrl: row.logoUrl,
      mode: row.mode,
      isDefault: row.key === settings.defaultGatewayKey,
      isReady: row.credentialsEncrypted !== null,
      adapter,
      credentials: row.credentialsEncrypted
        ? decryptCredentials<Record<string, unknown>>(row.credentialsEncrypted)
        : {},
    };
  };

  const keys = [preferredKey, settings.defaultGatewayKey].filter(
    (key): key is string => typeof key === "string" && key.length > 0,
  );
  for (const key of keys) {
    const row = await prisma.paymentGateway.findUnique({ where: { key } });
    if (!row) continue;
    const resolved = consider(row);
    if (resolved) return resolved;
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

/** Payout providers the admin enabled, for the seller-facing picker. */
export async function listPayoutProviders(): Promise<PayoutProvider[]> {
  const settings = await getPlatformSettings();
  const rows = await prisma.paymentGateway.findMany({
    where: { isEnabled: true, supportsPayouts: true },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    select: {
      key: true,
      name: true,
      logoUrl: true,
      mode: true,
      adapter: true,
      credentialsEncrypted: true,
    },
  });

  return rows
    .filter((row) => Boolean(getAdapter(row.adapter)?.createPayoutAccount))
    .map((row) => ({
      key: row.key,
      name: row.name,
      logoUrl: row.logoUrl,
      mode: row.mode,
      isDefault: row.key === settings.defaultGatewayKey,
      isReady: row.credentialsEncrypted !== null,
    }));
}

/**
 * Seller chooses which enabled provider pays them.
 *
 * Switching providers clears the stored account id: an account created at one
 * provider is meaningless at another, so onboarding must start fresh.
 */
export async function selectPayoutProvider(
  userId: string,
  gatewayKey: string,
): Promise<{ selectedGatewayKey: string }> {
  const settings = await getPlatformSettings();
  if (!settings.sellerOnboardingEnabled) {
    throw forbidden("Seller onboarding is currently disabled by the platform.");
  }

  const row = await prisma.paymentGateway.findUnique({ where: { key: gatewayKey } });
  if (!row || !row.isEnabled || !row.supportsPayouts) {
    throw notFound("Payout provider not found");
  }
  const adapter = getAdapter(row.adapter);
  if (!adapter?.createPayoutAccount) {
    throw badRequest("This provider cannot onboard seller accounts.");
  }
  if (!row.credentialsEncrypted) {
    throw badRequest("This provider is not configured yet. Pick another one or contact support.");
  }

  const existing = await prisma.sellerAccount.findUnique({ where: { userId } });
  const switching = Boolean(existing?.payoutGatewayKey && existing.payoutGatewayKey !== gatewayKey);

  await prisma.sellerAccount.upsert({
    where: { userId },
    update: {
      payoutGatewayKey: gatewayKey,
      ...(switching
        ? {
            stripeAccountId: null,
            connectStatus: "NOT_CONNECTED",
            payoutsEnabled: false,
            chargesEnabled: false,
          }
        : {}),
    },
    create: { userId, payoutGatewayKey: gatewayKey, connectStatus: "NOT_CONNECTED" },
  });

  logger.info({ userId, gatewayKey, switching }, "Payout provider selected");
  return { selectedGatewayKey: gatewayKey };
}

export async function getConnectStatus(userId: string): Promise<ConnectStatus> {
  const account = await prisma.sellerAccount.findUnique({ where: { userId } });
  const gateway = await resolvePayoutGateway(account?.payoutGatewayKey ?? null);

  const provider: PayoutProvider | null = gateway
    ? {
        key: gateway.key,
        name: gateway.name,
        logoUrl: gateway.logoUrl,
        mode: gateway.mode,
        isDefault: gateway.isDefault,
        isReady: gateway.isReady,
      }
    : null;

  if (!account) {
    return {
      connected: false,
      providerAccountId: null,
      accountId: null,
      status: "NOT_CONNECTED",
      payoutsEnabled: false,
      chargesEnabled: false,
      defaultCurrencyCode: "USD",
      disabledReason: null,
      provider,
      selectedGatewayKey: null,
    };
  }

  return {
    connected: Boolean(account.stripeAccountId),
    providerAccountId: account.stripeAccountId,
    accountId: account.stripeAccountId,
    status: account.connectStatus,
    payoutsEnabled: account.payoutsEnabled,
    chargesEnabled: account.chargesEnabled,
    defaultCurrencyCode: account.defaultCurrencyCode,
    disabledReason: null,
    provider,
    selectedGatewayKey: account.payoutGatewayKey,
  };
}

export async function refreshConnectStatus(userId: string): Promise<ConnectStatus> {
  const account = await prisma.sellerAccount.findUnique({ where: { userId } });
  if (!account?.stripeAccountId) return getConnectStatus(userId);

  const gateway = await resolvePayoutGateway(account.payoutGatewayKey);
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
      providerAccountId: updated.stripeAccountId,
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
        isReady: gateway.isReady,
      },
      selectedGatewayKey: updated.payoutGatewayKey,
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
  input: { country?: string; locale?: string; gatewayKey?: string },
): Promise<{ url: string; accountId: string }> {
  const settings = await getPlatformSettings();
  if (!settings.sellerOnboardingEnabled) {
    throw forbidden("Seller onboarding is currently disabled by the platform.");
  }

  const account = await prisma.sellerAccount.findUnique({ where: { userId } });

  // An explicit key in the request wins, then the stored choice, then defaults.
  if (input.gatewayKey && input.gatewayKey !== account?.payoutGatewayKey) {
    await selectPayoutProvider(userId, input.gatewayKey);
  }
  const preferred = input.gatewayKey ?? account?.payoutGatewayKey ?? null;

  const gateway = await resolvePayoutGateway(preferred);
  if (!gateway?.adapter.createPayoutAccount) {
    throw serviceUnavailable(
      "No payout provider is configured. Ask an admin to enable one in Admin -> Payment gateways.",
    );
  }

  // Only reuse an account that belongs to the resolved provider.
  const current = await prisma.sellerAccount.findUnique({ where: { userId } });
  const reusable =
    current?.payoutGatewayKey === gateway.key ? (current.stripeAccountId ?? null) : null;

  const buyer = await prisma.user.findUnique({ where: { id: userId }, select: { email: true } });
  const locale = input.locale ?? "en";

  const onboarding = await gateway.adapter.createPayoutAccount(gateway.credentials, {
    userId,
    email: buyer?.email,
    country: input.country,
    existingAccountId: reusable,
    returnUrl: absoluteUrl(`/${locale}/wallet/connect?return=1`),
    refreshUrl: absoluteUrl(`/${locale}/wallet/connect?refresh=1`),
  });

  await prisma.sellerAccount.upsert({
    where: { userId },
    update: {
      stripeAccountId: onboarding.accountId,
      payoutGatewayKey: gateway.key,
      connectStatus: "PENDING",
    },
    create: {
      userId,
      stripeAccountId: onboarding.accountId,
      payoutGatewayKey: gateway.key,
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
