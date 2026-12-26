import { publicEnv } from "@/config/env";

/**
 * CHANGE (seo): single source of truth for the public site identity.
 *
 * This file serves TWO consumers and must keep both contracts:
 *  1. `siteConfig` — the original client-safe object used by the auth services
 *     (email-otp, email-verification, password-reset, two-factor) and layouts.
 *  2. SITE_URL / absoluteUrl / IS_PREVIEW_DEPLOYMENT / SITE_SOCIALS — the SEO
 *     layer used by metadata, JSON-LD and the sitemap.
 *
 * Origin resolution: metadataBase used to fall back to VERCEL_URL, the
 * EPHEMERAL per-deployment hostname, so canonical/OG URLs (and now email
 * links) could point at a throwaway deploy domain. Production now always
 * resolves to the stable public origin. Attach a custom domain by setting
 * NEXT_PUBLIC_APP_URL and everything follows — zero code changes.
 */
const PRODUCTION_ORIGIN = "https://harbook.vercel.app";

function resolveSiteUrl(): string {
  // Validated public env first, then raw env, then the stable production host.
  const explicit =
    publicEnv.NEXT_PUBLIC_APP_URL?.trim() || process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (explicit) return explicit.replace(/\/+$/, "");
  if (process.env.VERCEL_ENV === "production") return PRODUCTION_ORIGIN;
  if (process.env.VERCEL_URL) return `https://${process.env.VERCEL_URL}`;
  return "http://localhost:3000";
}

export const SITE_URL = resolveSiteUrl();

/** Absolute URL for structured data / sitemap (paths start with "/"). */
export function absoluteUrl(path: string): string {
  if (/^https?:\/\//i.test(path)) return path;
  return `${SITE_URL}${path.startsWith("/") ? path : `/${path}`}`;
}

/** Preview/dev deployments must never compete with production in the index. */
export const IS_PREVIEW_DEPLOYMENT =
  process.env.VERCEL_ENV === "preview" || process.env.VERCEL_ENV === "development";

/**
 * Official Harbook social profiles — used by Organization.sameAs in JSON-LD
 * so Google ties the brand to a real entity (helps replace "Vercel" with
 * "Harbook" in search). Empty/invalid entries are filtered out automatically,
 * so the site never emits broken links.
 *
 * NOTE: keep these in sync with siteConfig.links below — Google reads both,
 * and conflicting handles weaken the entity signal.
 */
export const SITE_SOCIALS: string[] = [
  "https://www.linkedin.com/company/harbook",
  "https://x.com/harboook",
  "https://www.facebook.com/harbook",
  "https://github.com/Harbook",
];

/** Public site metadata (client-safe). Used by layouts, SEO and emails. */
export const siteConfig = {
  name: publicEnv.NEXT_PUBLIC_APP_NAME,
  description:
    "Publish articles and books, grow your audience, and earn — all in one platform.",
  // CHANGE (seo): same value as before when NEXT_PUBLIC_APP_URL is set, but
  // now trailing-slash-free and with a stable production fallback, so email
  // links can never point at a per-deployment host or produce "//verify".
  url: SITE_URL,
  ogImage: "/images/og-default.png",
  keywords: [
    "publishing",
    "articles",
    "books",
    "ebooks",
    "writing",
    "marketplace",
    "subscriptions",
    "self-publishing",
  ],
  links: {
    twitter: "https://twitter.com/Harbook",
    github: "https://github.com/Harbook",
    supportEmail: "support@example.com",
  },
  creator: "Harbook",
} as const;

export type SiteConfig = typeof siteConfig;