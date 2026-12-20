import { prisma } from "@/server/database/prisma";
import { createLogger } from "@/server/core/logger";
import { badRequest } from "@/server/core/errors";
import { MAX_BPS } from "@/config/constants";

/**
 * Platform-wide settings — read/written by admins from the dashboard.
 * Stored in the Setting table (key → JSON value), cached in-memory for 60s.
 * Every change is audited via AuditLog.
 */

const logger = createLogger("platform-settings");
const CACHE_TTL_MS = 60_000;

export interface PlatformSettings {
  /** Default commission in basis points (e.g. 2000 = 20%). */
  platformFeeBps: number;
  /** How long after a sale the money moves from pending → available. */
  refundWindowDays: number;
  /** Minimum payout amount in minor units. */
  payoutMinimumCents: number;
  /** The gateway key to use for new checkouts. null = payments disabled. */
  defaultGatewayKey: string | null;
  /** When false, /marketplace/checkout rejects every request. */
  checkoutEnabled: boolean;
  /** When false, sellers cannot request payouts (admin freeze). */
  payoutsEnabled: boolean;
  /** Free-form notice shown on the marketplace when checkout is disabled. */
  checkoutDisabledMessage: string | null;
  /** Whether new signups can enable a seller account. */
  sellerOnboardingEnabled: boolean;
  /** Updated at ISO timestamp. */
  updatedAt: string | null;
  updatedBy: { id: string; username: string } | null;
}

const DEFAULTS: PlatformSettings = {
  platformFeeBps: 2000,
  refundWindowDays: 7,
  payoutMinimumCents: 5000,
  defaultGatewayKey: null,
  checkoutEnabled: false,
  payoutsEnabled: false,
  checkoutDisabledMessage: null,
  sellerOnboardingEnabled: true,
  updatedAt: null,
  updatedBy: null,
};

let cache: { value: PlatformSettings; expiresAt: number } | null = null;

function parse(value: unknown): PlatformSettings {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return { ...DEFAULTS };
  }
  const row = value as Record<string, unknown>;
  return {
    platformFeeBps:
      typeof row.platformFeeBps === "number" ? row.platformFeeBps : DEFAULTS.platformFeeBps,
    refundWindowDays:
      typeof row.refundWindowDays === "number" ? row.refundWindowDays : DEFAULTS.refundWindowDays,
    payoutMinimumCents:
      typeof row.payoutMinimumCents === "number"
        ? row.payoutMinimumCents
        : DEFAULTS.payoutMinimumCents,
    defaultGatewayKey: typeof row.defaultGatewayKey === "string" ? row.defaultGatewayKey : null,
    checkoutEnabled: row.checkoutEnabled === true,
    payoutsEnabled: row.payoutsEnabled === true,
    checkoutDisabledMessage:
      typeof row.checkoutDisabledMessage === "string" ? row.checkoutDisabledMessage : null,
    sellerOnboardingEnabled: row.sellerOnboardingEnabled !== false,
    updatedAt: typeof row.updatedAt === "string" ? row.updatedAt : null,
    updatedBy:
      row.updatedBy && typeof row.updatedBy === "object"
        ? (row.updatedBy as { id: string; username: string })
        : null,
  };
}

export async function getPlatformSettings(forceRefresh = false): Promise<PlatformSettings> {
  if (!forceRefresh && cache && cache.expiresAt > Date.now()) return cache.value;

  const row = await prisma.setting.findUnique({ where: { key: "platform" } });
  const settings = parse(row?.value);

  cache = { value: settings, expiresAt: Date.now() + CACHE_TTL_MS };
  return settings;
}

export function invalidatePlatformSettingsCache(): void {
  cache = null;
}

export interface PlatformSettingsInput {
  platformFeeBps?: number;
  refundWindowDays?: number;
  payoutMinimumCents?: number;
  defaultGatewayKey?: string | null;
  checkoutEnabled?: boolean;
  payoutsEnabled?: boolean;
  checkoutDisabledMessage?: string | null;
  sellerOnboardingEnabled?: boolean;
}

function assertBps(value: number): void {
  if (!Number.isFinite(value) || value < 0 || value > MAX_BPS) {
    throw badRequest(`platformFeeBps must be between 0 and ${MAX_BPS}`, {
      field: "platformFeeBps",
    });
  }
}

function assertPositiveInt(value: number, field: string): void {
  if (!Number.isInteger(value) || value < 0) {
    throw badRequest(`${field} must be a non-negative integer`, { field });
  }
}

/**
 * Partial update: only the provided keys are changed. Returns the new settings.
 * The updatedBy snapshot is stored alongside for the admin UI.
 */
export async function updatePlatformSettings(
  input: PlatformSettingsInput,
  actor: { id: string; username: string } | null,
): Promise<PlatformSettings> {
  const current = await getPlatformSettings(true);
  const next: PlatformSettings = { ...current };

  if (input.platformFeeBps !== undefined) {
    assertBps(input.platformFeeBps);
    next.platformFeeBps = input.platformFeeBps;
  }
  if (input.refundWindowDays !== undefined) {
    assertPositiveInt(input.refundWindowDays, "refundWindowDays");
    if (input.refundWindowDays > 365) throw badRequest("refundWindowDays cannot exceed 365");
    next.refundWindowDays = input.refundWindowDays;
  }
  if (input.payoutMinimumCents !== undefined) {
    assertPositiveInt(input.payoutMinimumCents, "payoutMinimumCents");
    next.payoutMinimumCents = input.payoutMinimumCents;
  }
  // CHANGE (gateway-console): validate the key against the database so an
  // admin cannot point checkout at a gateway that does not exist.
  if (input.defaultGatewayKey !== undefined) {
    if (input.defaultGatewayKey !== null) {
      const exists = await prisma.paymentGateway.findUnique({
        where: { key: input.defaultGatewayKey },
        select: { key: true, supportsPayments: true },
      });
      if (!exists) {
        throw badRequest("Payment gateway not found", { field: "defaultGatewayKey" });
      }
      if (!exists.supportsPayments) {
        throw badRequest("This gateway does not accept payments", { field: "defaultGatewayKey" });
      }
    }
    next.defaultGatewayKey = input.defaultGatewayKey;
  }
  if (input.checkoutEnabled !== undefined) next.checkoutEnabled = input.checkoutEnabled;
  if (input.payoutsEnabled !== undefined) next.payoutsEnabled = input.payoutsEnabled;
  if (input.checkoutDisabledMessage !== undefined)
    next.checkoutDisabledMessage = input.checkoutDisabledMessage;
  if (input.sellerOnboardingEnabled !== undefined)
    next.sellerOnboardingEnabled = input.sellerOnboardingEnabled;

  // CHANGE (gateway-console): enabling checkout requires a gateway that is
  // actually ready — enabled, payment-capable and holding credentials.
  if (next.checkoutEnabled) {
    if (!next.defaultGatewayKey) {
      throw badRequest("Enable a default payment gateway before turning checkout on", {
        field: "defaultGatewayKey",
      });
    }
    const gateway = await prisma.paymentGateway.findUnique({
      where: { key: next.defaultGatewayKey },
      select: { isEnabled: true, supportsPayments: true, credentialsEncrypted: true },
    });
    if (!gateway?.isEnabled) {
      throw badRequest("The default payment gateway is disabled", { field: "defaultGatewayKey" });
    }
    if (!gateway.supportsPayments) {
      throw badRequest("The default payment gateway does not accept payments", {
        field: "defaultGatewayKey",
      });
    }
    if (!gateway.credentialsEncrypted) {
      throw badRequest("The default payment gateway has no credentials configured", {
        field: "defaultGatewayKey",
      });
    }
  }

  next.updatedAt = new Date().toISOString();
  next.updatedBy = actor;

  const serializable = {
    platformFeeBps: next.platformFeeBps,
    refundWindowDays: next.refundWindowDays,
    payoutMinimumCents: next.payoutMinimumCents,
    defaultGatewayKey: next.defaultGatewayKey,
    checkoutEnabled: next.checkoutEnabled,
    payoutsEnabled: next.payoutsEnabled,
    checkoutDisabledMessage: next.checkoutDisabledMessage,
    sellerOnboardingEnabled: next.sellerOnboardingEnabled,
    updatedAt: next.updatedAt,
    updatedBy: next.updatedBy,
  };

  await prisma.setting.upsert({
    where: { key: "platform" },
    update: {
      value: serializable as never,
      description: "Platform-wide marketplace settings",
      updatedById: actor?.id ?? null,
    },
    create: {
      key: "platform",
      value: serializable as never,
      description: "Platform-wide marketplace settings",
      updatedById: actor?.id ?? null,
    },
  });

  invalidatePlatformSettingsCache();
  logger.info({ actor, settings: serializable }, "Platform settings updated");

  return next;
}
