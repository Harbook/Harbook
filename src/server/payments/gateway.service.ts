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
import { getAdapter } from "@/server/payments/gateway-registry";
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
  /** CHANGE (gateway-console): exposed so the wizard can round-trip it. */
  feeCurrencyCode: string | null;
  supportedCurrencies: string[];
  hasCredentials: boolean;
  publicConfig: Record<string, unknown>;
  sortOrder: number;
  /** CHANGE (gateway-console): webhook control, limits and probe health. */
  webhookEnabled: boolean;
  webhookEvents: string[];
  minAmountCents: number | null;
  maxAmountCents: number | null;
  lastTestedAt: string | null;
  lastTestStatus: string | null;
  lastTestMessage: string | null;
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

/** Row shape shared by every read path (keeps summarize in one place). */
type GatewayRow = {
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
  webhookEnabled: boolean;
  webhookEvents: Prisma.JsonValue;
  minAmountCents: number | null;
  maxAmountCents: number | null;
  lastTestedAt: Date | null;
  lastTestStatus: string | null;
  lastTestMessage: string | null;
  createdAt: Date;
  updatedAt: Date;
};

function summarize(row: GatewayRow, defaultKey: string | null): GatewaySummary {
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
    feeCurrencyCode: row.feeCurrencyCode,
    supportedCurrencies: asStringArray(row.supportedCurrencies),
    hasCredentials: row.credentialsEncrypted !== null,
    publicConfig: asRecord(row.publicConfig),
    sortOrder: row.sortOrder,
    webhookEnabled: row.webhookEnabled,
    webhookEvents: asStringArray(row.webhookEvents),
    minAmountCents: row.minAmountCents,
    maxAmountCents: row.maxAmountCents,
    lastTestedAt: row.lastTestedAt?.toISOString() ?? null,
    lastTestStatus: row.lastTestStatus,
    lastTestMessage: row.lastTestMessage,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

/** Reads the configured default gateway key from platform settings. */
async function readDefaultKey(): Promise<string | null> {
  const settings = await prisma.setting.findUnique({ where: { key: "platform" } });
  const value = settings?.value;
  return value && typeof value === "object" && !Array.isArray(value)
    ? (((value as Record<string, unknown>).defaultGatewayKey as string | null) ?? null)
    : null;
}

export async function listGateways(viewer: { permissions: string[] }): Promise<GatewaySummary[]> {
  const rows = await prisma.paymentGateway.findMany({
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
  });

  // Non-admins only see enabled gateways; admins see everything.
  const isAdmin = hasPermission(viewer.permissions, "admin:finance");
  const visible = isAdmin ? rows : rows.filter((row) => row.isEnabled);
  const defaultKey = await readDefaultKey();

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

  const defaultKey = await readDefaultKey();
  const adapter = getAdapter(row.adapter);
  const base = summarize(row, defaultKey);

  let credentialsPreview: Record<string, string> = {};
  if (row.credentialsEncrypted) {
    try {
      const decrypted = decryptCredentials<Record<string, unknown>>(row.credentialsEncrypted);
      for (const field of adapter?.capabilities.credentialFields ?? []) {
        const value = decrypted[field.key];
        // Objects (mappings/templates) are shown as a short summary, not redacted,
        // because they contain no secrets — only field paths.
        credentialsPreview[field.key] =
          value && typeof value === "object" ? JSON.stringify(value) : redactCredential(value);
      }
    } catch {
      credentialsPreview = { _error: "Could not decrypt stored credentials" };
    }
  }

  return { ...base, credentialsPreview, capabilities: adapter?.capabilities };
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
  webhookEnabled?: boolean;
  webhookEvents?: string[];
  minAmountCents?: number | null;
  maxAmountCents?: number | null;
}

const KEY_PATTERN = /^[a-z0-9][a-z0-9-_]{1,38}[a-z0-9]$/;

/** Shared guard for the optional charge window. */
function assertAmountWindow(min?: number | null, max?: number | null): void {
  if (min != null && max != null && max < min) {
    throw badRequest("maxAmountCents must be greater than or equal to minAmountCents", {
      field: "maxAmountCents",
    });
  }
}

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

  assertAmountWindow(input.minAmountCents, input.maxAmountCents);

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
      webhookEnabled: input.webhookEnabled ?? true,
      webhookEvents: (input.webhookEvents ?? []) as never,
      minAmountCents: input.minAmountCents ?? null,
      maxAmountCents: input.maxAmountCents ?? null,
    },
  });

  return summarize(row, await readDefaultKey());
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
  webhookEnabled?: boolean;
  webhookEvents?: string[];
  minAmountCents?: number | null;
  maxAmountCents?: number | null;
}

export async function updateGateway(
  id: string,
  input: UpdateGatewayInput,
): Promise<GatewaySummary> {
  const existing = await prisma.paymentGateway.findUnique({ where: { id } });
  if (!existing) throw notFound("Gateway not found");

  assertAmountWindow(
    input.minAmountCents !== undefined ? input.minAmountCents : existing.minAmountCents,
    input.maxAmountCents !== undefined ? input.maxAmountCents : existing.maxAmountCents,
  );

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
      ...(input.webhookEnabled !== undefined ? { webhookEnabled: input.webhookEnabled } : {}),
      ...(input.webhookEvents !== undefined ? { webhookEvents: input.webhookEvents as never } : {}),
      ...(input.minAmountCents !== undefined ? { minAmountCents: input.minAmountCents } : {}),
      ...(input.maxAmountCents !== undefined ? { maxAmountCents: input.maxAmountCents } : {}),
    },
  });

  return summarize(row, await readDefaultKey());
}

/**
 * Encrypt and store credentials.
 *
 * CHANGE (gateway-console): `merge` keeps previously stored values so an admin
 * can rotate a single secret without re-typing every field. Required-field and
 * adapter validation always run against the FINAL merged object.
 */
export async function setGatewayCredentials(
  id: string,
  credentials: Record<string, unknown>,
  options: { merge?: boolean } = {},
): Promise<GatewaySummary> {
  const row = await prisma.paymentGateway.findUnique({ where: { id } });
  if (!row) throw notFound("Gateway not found");

  const adapter = getAdapter(row.adapter);
  if (!adapter) throw badRequest(`Unknown adapter: ${row.adapter}`);

  let next: Record<string, unknown> = credentials;
  if (options.merge && row.credentialsEncrypted) {
    try {
      const current = decryptCredentials<Record<string, unknown>>(row.credentialsEncrypted);
      next = { ...current, ...credentials };
    } catch {
      // Unreadable envelope: fall back to replacing it entirely.
      next = credentials;
    }
  }

  for (const field of adapter.capabilities.credentialFields) {
    const value = next[field.key];
    if (field.required && (value === undefined || value === null || value === "")) {
      throw badRequest(`Missing required credential: ${field.label}`, { field: field.key });
    }
  }

  if (adapter.validateCredentials) {
    await adapter.validateCredentials(next);
  }

  const updated = await prisma.paymentGateway.update({
    where: { id },
    data: { credentialsEncrypted: encryptCredentials(next) },
  });

  return summarize(updated, await readDefaultKey());
}

export interface GatewayTestResult {
  ok: boolean;
  status: "ok" | "failed";
  message: string;
  checkedAt: string;
  /** Which configuration blocks are present, for the admin health panel. */
  checks: Array<{ key: string; ok: boolean; message?: string }>;
}

/**
 * CHANGE (gateway-console): configuration probe.
 *
 * Validates the stored configuration end-to-end WITHOUT moving money:
 * adapter resolution, envelope decryption, required fields and the adapter's
 * own validateCredentials(). It never performs a live charge, so it is safe to
 * run on a production gateway at any time.
 */
export async function testGatewayConnection(id: string): Promise<GatewayTestResult> {
  const row = await prisma.paymentGateway.findUnique({ where: { id } });
  if (!row) throw notFound("Gateway not found");

  const checks: Array<{ key: string; ok: boolean; message?: string }> = [];
  const checkedAt = new Date();
  let ok = true;
  let message = "Configuration is valid";

  const adapter = getAdapter(row.adapter);
  checks.push({
    key: "adapter",
    ok: Boolean(adapter),
    message: adapter ? adapter.name : row.adapter,
  });
  if (!adapter) {
    ok = false;
    message = `No adapter registered for ${row.adapter}`;
  }

  if (!row.credentialsEncrypted) {
    checks.push({ key: "credentials", ok: false });
    ok = false;
    message = "No credentials stored for this gateway";
  } else {
    try {
      const credentials = decryptCredentials<Record<string, unknown>>(row.credentialsEncrypted);
      checks.push({ key: "credentials", ok: true });

      const missing = (adapter?.capabilities.credentialFields ?? [])
        .filter((field) => field.required)
        .filter((field) => {
          const value = credentials[field.key];
          return value === undefined || value === null || value === "";
        })
        .map((field) => field.key);

      checks.push({ key: "requiredFields", ok: missing.length === 0, message: missing.join(", ") });
      if (missing.length > 0) {
        ok = false;
        message = `Missing required credentials: ${missing.join(", ")}`;
      }

      if (ok && adapter?.validateCredentials) {
        try {
          await adapter.validateCredentials(credentials);
          checks.push({ key: "adapterValidation", ok: true });
        } catch (error) {
          ok = false;
          message = error instanceof Error ? error.message : "Adapter validation failed";
          checks.push({ key: "adapterValidation", ok: false, message });
        }
      }
    } catch (error) {
      ok = false;
      message = "Stored credentials could not be decrypted";
      checks.push({
        key: "credentials",
        ok: false,
        message: error instanceof Error ? error.message : undefined,
      });
    }
  }

  if (ok && row.supportsPayments) {
    const publicConfig = asRecord(row.publicConfig);
    const needsCheckoutUrl = row.adapter === "custom-webhook";
    const hasUrl =
      typeof publicConfig.checkoutUrl === "string" && publicConfig.checkoutUrl.length > 0;
    if (needsCheckoutUrl && !hasUrl) {
      ok = false;
      message = "publicConfig.checkoutUrl is required for this adapter";
    }
    checks.push({ key: "checkout", ok: !needsCheckoutUrl || hasUrl });
  }

  const status = ok ? "ok" : "failed";
  await prisma.paymentGateway.update({
    where: { id },
    data: {
      lastTestedAt: checkedAt,
      lastTestStatus: status,
      lastTestMessage: message.slice(0, 500),
    },
  });

  return { ok, status, message, checkedAt: checkedAt.toISOString(), checks };
}

export async function deleteGateway(id: string): Promise<void> {
  const row = await prisma.paymentGateway.findUnique({ where: { id } });
  if (!row) throw notFound("Gateway not found");

  const defaultKey = await readDefaultKey();
  if (defaultKey === row.key) {
    throw forbidden("Cannot delete the default payment gateway. Choose another default first.");
  }

  await prisma.paymentGateway.delete({ where: { id } });
}

/** Set a gateway as the default for checkout. */
export async function setDefaultGateway(
  gatewayKey: string,
  actor: { id: string; username: string },
): Promise<void> {
  const gateway = await prisma.paymentGateway.findUnique({ where: { key: gatewayKey } });
  if (!gateway) throw notFound("Gateway not found");
  if (!gateway.isEnabled) throw badRequest("Cannot set a disabled gateway as default");
  if (!gateway.credentialsEncrypted) {
    throw badRequest("Gateway must have credentials configured before being set as default");
  }

  await updatePlatformSettings({ defaultGatewayKey: gatewayKey }, actor);
  invalidatePlatformSettingsCache();
}

/** Resolve a gateway row for checkout. */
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
  if (!settings.defaultGatewayKey) throw badRequest("No default payment gateway is configured");

  const gateway = await prisma.paymentGateway.findUnique({
    where: { key: settings.defaultGatewayKey },
  });
  if (!gateway) throw badRequest("Default payment gateway not found");
  if (!gateway.isEnabled) throw badRequest("Default payment gateway is disabled");
  // CHANGE (gateway-console): a payout-only gateway must never take checkout.
  if (!gateway.supportsPayments) {
    throw badRequest("Default payment gateway does not accept payments");
  }
  if (!gateway.credentialsEncrypted)
    throw badRequest("Default payment gateway has no credentials configured");

  const adapter = getAdapter(gateway.adapter);
  if (!adapter) throw badRequest(`No adapter registered for ${gateway.adapter}`);

  return {
    gateway,
    credentials: decryptCredentials<unknown>(gateway.credentialsEncrypted),
    adapter,
  };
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
  const defaultKey = await readDefaultKey();
  return paginatedResult(
    rows.map((row) => summarize(row, defaultKey)),
    total,
    page,
    pageSize,
  );
}
