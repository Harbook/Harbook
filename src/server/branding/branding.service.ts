import { prisma } from "@/server/database/prisma";
import { createLogger } from "@/server/core/logger";

const logger = createLogger("branding");

export interface Branding {
  appName: string;
  tagline: string;
  logoUrl: string;
  logoLightUrl: string;
  logoDarkUrl: string;
  faviconUrl: string;
  supportEmail: string;
  updatedAt: string | null;
}

export const BRANDING_DEFAULTS: Branding = {
  appName: "Harbook",
  tagline: "Publish anything. Reach everyone.",
  logoUrl: "/logo.svg",
  logoLightUrl: "/logo-light.svg",
  logoDarkUrl: "/logo-dark.svg",
  faviconUrl: "/logo.svg",
  supportEmail: "support@example.com",
  updatedAt: null,
};

const CACHE_TTL_MS = 60_000;
const FAILURE_CACHE_TTL_MS = 15_000; // retry sooner after a DB failure
let cache: { value: Branding; expiresAt: number } | null = null;

function isAssetUrl(value: string): boolean {
  return value.startsWith("/") || /^https?:\/\//i.test(value);
}

function pickString(value: unknown, fallback: string, max: number): string {
  if (typeof value !== "string") return fallback;
  const trimmed = value.trim();
  if (!trimmed) return fallback;
  return trimmed.slice(0, max);
}

function pickAsset(value: unknown, fallback: string): string {
  if (typeof value !== "string") return fallback;
  const trimmed = value.trim();
  return isAssetUrl(trimmed) ? trimmed : fallback;
}

function pickEmail(value: unknown, fallback: string): string {
  if (typeof value !== "string") return fallback;
  const trimmed = value.trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed) ? trimmed : fallback;
}

export function normalizeBranding(input: unknown): Branding {
  const row =
    input && typeof input === "object" && !Array.isArray(input)
      ? (input as Record<string, unknown>)
      : {};
  const logoUrl = pickAsset(row.logoUrl, BRANDING_DEFAULTS.logoUrl);

  return {
    appName: pickString(row.appName, BRANDING_DEFAULTS.appName, 80),
    tagline: pickString(row.tagline, BRANDING_DEFAULTS.tagline, 160),
    logoUrl,
    logoLightUrl: pickAsset(row.logoLightUrl, logoUrl),
    logoDarkUrl: pickAsset(row.logoDarkUrl, logoUrl),
    faviconUrl: pickAsset(row.faviconUrl, logoUrl),
    supportEmail: pickEmail(row.supportEmail, BRANDING_DEFAULTS.supportEmail),
    updatedAt: typeof row.updatedAt === "string" ? row.updatedAt : null,
  };
}

/**
 * Read branding. NEVER throws — the root layout depends on this, so a database
 * outage must degrade to defaults instead of taking the whole site down.
 */
export async function getBranding(forceRefresh = false): Promise<Branding> {
  if (!forceRefresh && cache && cache.expiresAt > Date.now()) return cache.value;

  try {
    const row = await prisma.setting.findUnique({ where: { key: "branding" } });
    const branding = normalizeBranding(row?.value);
    cache = { value: branding, expiresAt: Date.now() + CACHE_TTL_MS };
    return branding;
  } catch (error) {
    logger.warn(
      { err: error instanceof Error ? error.message : String(error) },
      "Branding lookup failed — serving defaults",
    );
    const fallback = cache?.value ?? BRANDING_DEFAULTS;
    cache = { value: fallback, expiresAt: Date.now() + FAILURE_CACHE_TTL_MS };
    return fallback;
  }
}

export function invalidateBrandingCache(): void {
  cache = null;
}

export interface BrandingInput {
  appName?: string;
  tagline?: string;
  logoUrl?: string;
  logoLightUrl?: string;
  logoDarkUrl?: string;
  faviconUrl?: string;
  supportEmail?: string;
}

export async function updateBranding(
  input: BrandingInput,
  actorId: string | null,
): Promise<Branding> {
  const current = await getBranding(true);
  const next = normalizeBranding({
    ...current,
    ...input,
    logoLightUrl: input.logoLightUrl ?? input.logoUrl ?? current.logoLightUrl,
    logoDarkUrl: input.logoDarkUrl ?? input.logoUrl ?? current.logoDarkUrl,
    faviconUrl: input.faviconUrl ?? input.logoUrl ?? current.faviconUrl,
    updatedAt: new Date().toISOString(),
  });

  await prisma.setting.upsert({
    where: { key: "branding" },
    update: { value: next as never, description: "Platform branding", updatedById: actorId },
    create: {
      key: "branding",
      value: next as never,
      description: "Platform branding",
      updatedById: actorId,
    },
  });

  if (actorId) {
    await prisma.auditLog.create({
      data: {
        actorId,
        action: "branding.updated",
        targetType: "SETTING",
        targetId: "branding",
        metadata: { appName: next.appName, logoUrl: next.logoUrl },
      },
    });
  }

  invalidateBrandingCache();
  logger.info({ actorId, appName: next.appName }, "Branding updated");
  return next;
}
