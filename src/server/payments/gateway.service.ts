import type { Prisma } from "@prisma/client";
import { prisma } from "@/server/database/prisma";
import { badRequest, forbidden, notFound } from "@/server/core/errors";
import { getPagination, paginatedResult } from "@/server/core/pagination";
import { hasPermission } from "@/config/permissions";
import {
  encryptCredentials,
  decryptCredentials,
  redactCredential,
} from "@/server/payments/credentials.crypto";
import { ADAPTER_REGISTRY, getAdapter } from "@/server/payments/gateway-registry";
import {
  invalidatePlatformSettingsCache,
  updatePlatformSettings,
} from "@/server/payments/settings.service";
import type { Paginated, PaginationQuery } from "@/types/api.types";

export interface GatewaySummary {
  id: string;
  key: string;
  slug: string;
  adapter: string;
  name: string;
  logoUrl: string | null;
  description: string | null;
  docsUrl: string | null;
  mode: string;
  isEnabled: boolean;
  isFeatured: boolean;
  isDefault: boolean;
  supportsPayments: boolean;
  supportsPayouts: boolean;
  supportsSubscriptions: boolean;
  feeType: string;
  feeFixedCents: number;
  feePercentBps: number;
  supportedCurrencies: string[];
  /** True when the admin has stored credentials for this gateway. */
  hasCredentials: boolean;
  publicConfig: Record<string, unknown>;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface GatewayDetail extends GatewaySummary {
  /** Credentials are NEVER returned in plaintext. Redacted only. */
  credentialsPreview: Record<string, string>;
  capabilities?: {
    credentialFields: Array<{
      key: string;
      label: string;
      secret: boolean;
      required: boolean;
      hint?: string;
    }>;
    publicConfigFields: Array<{ key: string; label: string; hint?: string }>;
  };
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function asStringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : [];
}

function summarize(
  row: {
    id: string;
    key: string;
    slug: string;
    adapter: string;
    name: string;
    logoUrl: string | null;
    description: string | null;
    docsUrl: string | null;
    mode: string;
    isEnabled: boolean;
    isFeatured: boolean;
    supportsPayments: boolean;
    supportsPayouts: boolean;
    supportsSubscriptions: boolean;
    credentialsEncrypted: string | null;
    publicConfig: Prisma.JsonValue;
    feeType: string;
    feeFixedCents: number;
    feePercentBps: number;
    feeCurrencyCode: string | null;
    supportedCurrencies: Prisma.JsonValue;
    sortOrder: number;
    createdAt: Date;
    updatedAt: Date;
  },
  defaultKey: string | null,
): GatewaySummary {
  return {
    id: row.id,
    key: row.key,
    slug: row.slug,
    adapter: row.adapter,
    name: row.name,
    logoUrl: row.logoUrl,
    description: row.description,
    docsUrl: row.docsUrl,
    mode: row.mode,
    isEnabled: row.isEnabled,
    isFeatured: row.isFeatured,
    isDefault: row.key === defaultKey,
    supportsPayments: row.supportsPayments,
    supportsPayouts: row.supportsPayouts,
    supportsSubscriptions: row.supportsSubscriptions,
    feeType: row.feeType,
    feeFixedCents: row.feeFixedCents,
    feePercentBps: row.feePercentBps,
    supportedCurrencies: asStringArray(row.supportedCurrencies),
    hasCredentials: row.credentialsEncrypted !== null,
    publicConfig: asRecord(row.publicConfig),
    sortOrder: row.sortOrder,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function listGateways(viewer: { permissions: string[] }): Promise<GatewaySummary[]> {
  const rows = await prisma.paymentGateway.findMany({
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
  });
  // Non-admins only see enabled gateways; admins see everything.
  const isAdmin = hasPermission(viewer.permissions, "admin:finance");
  const visible = isAdmin ? rows : rows.filter((row) => row.isEnabled);
  const settings = await prisma.setting.findUnique({ where: { key: "platform" } });
  const defaultKey =
    settings?.value && typeof settings.value === "object" && !Array.isArray(settings.value)
      ? ((settings.value as Record<string, unknown>).defaultGatewayKey as string | null)
      : null;

  return visible.map((row) => summarize(row, defaultKey));
}

export async function getGateway(
  id: string,
  viewer: { permissions: string[] },
): Promise<GatewayDetail> {
  const row = await prisma.paymentGateway.findUnique({ where: { id } });
  if (!row) throw notFound("Gateway not found");
  if (!row.isEnabled && !hasPermission(viewer.permissions, "admin:finance")) {
    throw notFound("Gateway not found");
  }

  const settings = await prisma.setting.findUnique({ where: { key: "platform" } });
  const defaultKey =
    settings?.value && typeof settings.value === "object" && !Array.isArray(settings.value)
      ? ((settings.value as Record<string, unknown>).defaultGatewayKey as string | null)
      : null;

  const adapter = getAdapter(row.adapter);
  const base = summarize(row, defaultKey);

  let credentialsPreview: Record<string, string> = {};
  if (row.credentialsEncrypted) {
    try {
      const decrypted = decryptCredentials<Record<string, unknown>>(row.credentialsEncrypted);
      for (const field of adapter?.capabilities.credentialFields ?? []) {
        const value = decrypted[field.key];
        credentialsPreview[field.key] = redactCredential(value);
      }
    } catch {
      credentialsPreview = { _error: "Could not decrypt stored credentials" };
    }
  }

  return {
    ...base,
    credentialsPreview,
    capabilities: adapter?.capabilities,
  };
}

export interface CreateGatewayInput {
  key: string;
  slug: string;
  adapter: string;
  name: string;
  logoUrl?: string | null;
  description?: string | null;
  docsUrl?: string | null;
  mode?: "SANDBOX" | "LIVE";
  isEnabled?: boolean;
  isFeatured?: boolean;
  supportsPayments?: boolean;
  supportsPayouts?: boolean;
  supportsSubscriptions?: boolean;
  feeType?: "FREE" | "FIXED" | "PERCENT" | "FIXED_PLUS_PERCENT";
  feeFixedCents?: number;
  feePercentBps?: number;
  feeCurrencyCode?: string | null;
  supportedCurrencies?: string[];
  publicConfig?: Record<string, unknown>;
  sortOrder?: number;
}

const KEY_PATTERN = /^[a-z0-9][a-z0-9-_]{1,38}[a-z0-9]$/;

export async function createGateway(input: CreateGatewayInput): Promise<GatewaySummary> {
  if (!KEY_PATTERN.test(input.key)) {
    throw badRequest(
      "Gateway key must be lowercase alphanumeric with dashes/underscores (2–40 chars)",
      { field: "key" },
    );
  }
  const adapter = getAdapter(input.adapter);
  if (!adapter) {
    throw badRequest(`Unknown adapter: ${input.adapter}`, { field: "adapter" });
  }

  const existing = await prisma.paymentGateway.findFirst({
    where: { OR: [{ key: input.key }, { slug: input.slug }] },
  });
  if (existing) throw badRequest("A gateway with this key or slug already exists");

  const row = await prisma.paymentGateway.create({
    data: {
      key: input.key,
      slug: input.slug,
      adapter: input.adapter,
      name: input.name,
      logoUrl: input.logoUrl ?? null,
      description: input.description ?? null,
      docsUrl: input.docsUrl ?? null,
      mode: input.mode ?? "SANDBOX",
      isEnabled: input.isEnabled ?? false,
      isFeatured: input.isFeatured ?? false,
      supportsPayments: input.supportsPayments ?? adapter.capabilities.payments,
      supportsPayouts: input.supportsPayouts ?? adapter.capabilities.payouts,
      supportsSubscriptions: input.supportsSubscriptions ?? adapter.capabilities.subscriptions,
      feeType: input.feeType ?? "FREE",
      feeFixedCents: input.feeFixedCents ?? 0,
      feePercentBps: input.feePercentBps ?? 0,
      feeCurrencyCode: input.feeCurrencyCode ?? null,
      supportedCurrencies: (input.supportedCurrencies ?? []) as never,
      publicConfig: (input.publicConfig ?? {}) as never,
      sortOrder: input.sortOrder ?? 0,
    },
  });

  return summarize(row, null);
}

export interface UpdateGatewayInput {
  name?: string;
  logoUrl?: string | null;
  description?: string | null;
  docsUrl?: string | null;
  mode?: "SANDBOX" | "LIVE";
  isEnabled?: boolean;
  isFeatured?: boolean;
  supportsPayments?: boolean;
  supportsPayouts?: boolean;
  supportsSubscriptions?: boolean;
  feeType?: "FREE" | "FIXED" | "PERCENT" | "FIXED_PLUS_PERCENT";
  feeFixedCents?: number;
  feePercentBps?: number;
  feeCurrencyCode?: string | null;
  supportedCurrencies?: string[];
  publicConfig?: Record<string, unknown>;
  sortOrder?: number;
}

export async function updateGateway(
  id: string,
  input: UpdateGatewayInput,
): Promise<GatewaySummary> {
  const existing = await prisma.paymentGateway.findUnique({ where: { id } });
  if (!existing) throw notFound("Gateway not found");

  const row = await prisma.paymentGateway.update({
    where: { id },
    data: {
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.logoUrl !== undefined ? { logoUrl: input.logoUrl } : {}),
      ...(input.description !== undefined ? { description: input.description } : {}),
      ...(input.docsUrl !== undefined ? { docsUrl: input.docsUrl } : {}),
      ...(input.mode !== undefined ? { mode: input.mode } : {}),
      ...(input.isEnabled !== undefined ? { isEnabled: input.isEnabled } : {}),
      ...(input.isFeatured !== undefined ? { isFeatured: input.isFeatured } : {}),
      ...(input.supportsPayments !== undefined ? { supportsPayments: input.supportsPayments } : {}),
      ...(input.supportsPayouts !== undefined ? { supportsPayouts: input.supportsPayouts } : {}),
      ...(input.supportsSubscriptions !== undefined
        ? { supportsSubscriptions: input.supportsSubscriptions }
        : {}),
      ...(input.feeType !== undefined ? { feeType: input.feeType } : {}),
      ...(input.feeFixedCents !== undefined ? { feeFixedCents: input.feeFixedCents } : {}),
      ...(input.feePercentBps !== undefined ? { feePercentBps: input.feePercentBps } : {}),
      ...(input.feeCurrencyCode !== undefined ? { feeCurrencyCode: input.feeCurrencyCode } : {}),
      ...(input.supportedCurrencies !== undefined
        ? { supportedCurrencies: input.supportedCurrencies as never }
        : {}),
      ...(input.publicConfig !== undefined ? { publicConfig: input.publicConfig as never } : {}),
      ...(input.sortOrder !== undefined ? { sortOrder: input.sortOrder } : {}),
    },
  });

  const settings = await prisma.setting.findUnique({ where: { key: "platform" } });
  const defaultKey =
    settings?.value && typeof settings.value === "object" && !Array.isArray(settings.value)
      ? ((settings.value as Record<string, unknown>).defaultGatewayKey as string | null)
      : null;

  return summarize(row, defaultKey);
}

/**
 * Encrypt and store credentials. The adapter's validateCredentials() runs
 * first so admins get immediate feedback on malformed keys.
 */
export async function setGatewayCredentials(
  id: string,
  credentials: Record<string, unknown>,
): Promise<GatewaySummary> {
  const row = await prisma.paymentGateway.findUnique({ where: { id } });
  if (!row) throw notFound("Gateway not found");

  const adapter = getAdapter(row.adapter);
  if (!adapter) throw badRequest(`Unknown adapter: ${row.adapter}`);

  // Enforce required fields from the adapter's capability spec.
  for (const field of adapter.capabilities.credentialFields) {
    if (
      field.required &&
      (credentials[field.key] === undefined ||
        credentials[field.key] === null ||
        credentials[field.key] === "")
    ) {
      throw badRequest(`Missing required credential: ${field.label}`, { field: field.key });
    }
  }

  if (adapter.validateCredentials) {
    await adapter.validateCredentials(credentials);
  }

  const envelope = encryptCredentials(credentials);

  const updated = await prisma.paymentGateway.update({
    where: { id },
    data: { credentialsEncrypted: envelope },
  });

  const settings = await prisma.setting.findUnique({ where: { key: "platform" } });
  const defaultKey =
    settings?.value && typeof settings.value === "object" && !Array.isArray(settings.value)
      ? ((settings.value as Record<string, unknown>).defaultGatewayKey as string | null)
      : null;

  return summarize(updated, defaultKey);
}

export async function deleteGateway(id: string): Promise<void> {
  const row = await prisma.paymentGateway.findUnique({ where: { id } });
  if (!row) throw notFound("Gateway not found");

  const settings = await prisma.setting.findUnique({ where: { key: "platform" } });
  const defaultKey =
    settings?.value && typeof settings.value === "object" && !Array.isArray(settings.value)
      ? ((settings.value as Record<string, unknown>).defaultGatewayKey as string | null)
      : null;

  if (defaultKey === row.key) {
    throw forbidden("Cannot delete the default payment gateway. Choose another default first.");
  }

  await prisma.paymentGateway.delete({ where: { id } });
}

/**
 * Set a gateway as the default for checkout.
 * This updates the platform settings and invalidates the cache immediately.
 */
export async function setDefaultGateway(
  gatewayKey: string,
  actor: { id: string; username: string },
): Promise<void> {
  const gateway = await prisma.paymentGateway.findUnique({ where: { key: gatewayKey } });
  if (!gateway) throw notFound("Gateway not found");
  if (!gateway.isEnabled) {
    throw badRequest("Cannot set a disabled gateway as default");
  }
  if (!gateway.credentialsEncrypted) {
    throw badRequest("Gateway must have credentials configured before being set as default");
  }

  await updatePlatformSettings({ defaultGatewayKey: gatewayKey }, actor);
  invalidatePlatformSettingsCache(); // ✅ الاستخدام الصحيح هنا
}

/**
 * Resolve a gateway row for checkout. Throws when checkout is disabled or
 * the selected gateway is not ready.
 */
export async function resolveActiveGateway(): Promise<{
  gateway: Prisma.PaymentGatewayGetPayload<Record<string, never>>;
  credentials: unknown;
  adapter: NonNullable<ReturnType<typeof getAdapter>>;
}> {
  const { getPlatformSettings } = await import("@/server/payments/settings.service");
  const settings = await getPlatformSettings();

  if (!settings.checkoutEnabled) {
    throw badRequest(
      settings.checkoutDisabledMessage ?? "Checkout is currently disabled by the platform",
      {
        field: "checkoutEnabled",
      },
    );
  }
  if (!settings.defaultGatewayKey) {
    throw badRequest("No default payment gateway is configured");
  }

  const gateway = await prisma.paymentGateway.findUnique({
    where: { key: settings.defaultGatewayKey },
  });
  if (!gateway) throw badRequest("Default payment gateway not found");
  if (!gateway.isEnabled) throw badRequest("Default payment gateway is disabled");
  if (!gateway.credentialsEncrypted) {
    throw badRequest("Default payment gateway has no credentials configured");
  }

  const adapter = getAdapter(gateway.adapter);
  if (!adapter) throw badRequest(`No adapter registered for ${gateway.adapter}`);

  const credentials = decryptCredentials<unknown>(gateway.credentialsEncrypted);
  return { gateway, credentials, adapter };
}

/** Admin-only pagination helper for the /admin/transactions page. */
export async function listGatewaysPaginated(
  query: PaginationQuery,
): Promise<Paginated<GatewaySummary>> {
  const { page, pageSize, skip, take } = getPagination(query);
  const [rows, total] = await Promise.all([
    prisma.paymentGateway.findMany({
      skip,
      take,
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    }),
    prisma.paymentGateway.count(),
  ]);
  const settings = await prisma.setting.findUnique({ where: { key: "platform" } });
  const defaultKey =
    settings?.value && typeof settings.value === "object" && !Array.isArray(settings.value)
      ? ((settings.value as Record<string, unknown>).defaultGatewayKey as string | null)
      : null;
  return paginatedResult(
    rows.map((row) => summarize(row, defaultKey)),
    total,
    page,
    pageSize,
  );
}
