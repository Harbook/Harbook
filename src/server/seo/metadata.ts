import type { Metadata } from "next";
import { getBranding } from "@/server/branding/branding.service";
import { routing } from "@/i18n/routing";
import { IS_PREVIEW_DEPLOYMENT } from "@/config/site";

/**
 * CHANGE (seo): the central metadata factory for EVERY public page.
 *
 * Every page gets: a unique content-derived description, a locale-aware
 * canonical, en/ar/x-default hreflang, matching OpenGraph + Twitter, and
 * noindex for private/preview content.
 *
 * CHANGE (seo-7): two additions.
 *  1. Titles are fitted to the SERP budget. The root template appends
 *     " | Brand", so a long book title + subtitle used to push the brand off
 *     the visible result. clampTitle trims at a word boundary BEFORE the
 *     suffix is added, so the brand always survives.
 *  2. OG images accept alt text and optional intrinsic dimensions. Declaring
 *     wrong dimensions is worse than omitting them, so width/height are only
 *     emitted when the caller actually knows them (generated cards already
 *     declare their own size through the file-based route).
 */

export interface SeoImage {
  url: string;
  alt?: string;
  width?: number;
  height?: number;
}

export interface PageSeoInput {
  locale: string;
  title: string;
  description: string | null | undefined;
  /** Locale-free path: "" for home, "/articles", `/books/${slug}` ... */
  path: string;
  type?: "website" | "article" | "profile" | "book";
  noIndex?: boolean;
  absoluteTitle?: boolean;
  ogImages?: Array<string | SeoImage>;
  fallbackDescription?: string;
  publishedTime?: string | null;
  modifiedTime?: string | null;
  authors?: string[];
}

/** SERP budget: Google truncates titles around 60 characters / 600px. */
const TITLE_BUDGET = 60;

/** Trim at a word boundary and append an ellipsis only when actually cut. */
export function clampTitle(text: string, max: number): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max - 1);
  const lastSpace = cut.lastIndexOf(" ");
  return `${(lastSpace > max * 0.6 ? cut.slice(0, lastSpace) : cut).trimEnd()}…`;
}

/** Collapse whitespace and clamp to a SERP-safe length (~160 chars). */
export function cleanDescription(
  text: string | null | undefined,
  fallback: string,
  max = 160,
): string {
  const collapsed = (text ?? "").replace(/\s+/g, " ").trim();
  if (!collapsed) return fallback;
  return collapsed.length > max
    ? collapsed.slice(0, max - 1).trimEnd() + "…"
    : collapsed;
}

export async function buildPageMetadata(input: PageSeoInput): Promise<Metadata> {
  const branding = await getBranding();
  const { locale, path, type = "website" } = input;

  const languages: Record<string, string> = {
    "x-default": `/${routing.defaultLocale}${path}`,
  };
  for (const l of routing.locales) languages[l] = `/${l}${path}`;

  const canonical = `/${locale}${path}`;
  const description = cleanDescription(
    input.description,
    input.fallbackDescription ?? branding.tagline,
  );

  // The root title template appends " | Brand" — reserve that width first.
  const suffixWidth = input.absoluteTitle ? 0 : ` | ${branding.appName}`.length;
  const fittedTitle = clampTitle(input.title, TITLE_BUDGET - suffixWidth);

  const ogType = type === "website" ? "website" : "article";
  const isArticleFamily = ogType === "article";

  const images = (input.ogImages ?? [])
    .map((image) => (typeof image === "string" ? { url: image } : image))
    .filter((image) => Boolean(image.url))
    .map((image) => ({
      url: image.url,
      ...(image.alt ? { alt: image.alt } : {}),
      ...(image.width ? { width: image.width } : {}),
      ...(image.height ? { height: image.height } : {}),
    }));

  return {
    title: input.absoluteTitle ? { absolute: fittedTitle } : fittedTitle,
    description,
    alternates: { canonical, languages },
    openGraph: {
      type: ogType,
      url: canonical,
      siteName: branding.appName,
      title: input.title,
      description,
      locale: locale === "ar" ? "ar_EG" : "en_US",
      ...(images.length > 0 ? { images } : {}),
      ...(isArticleFamily
        ? {
            ...(input.publishedTime ? { publishedTime: input.publishedTime } : {}),
            ...(input.modifiedTime ? { modifiedTime: input.modifiedTime } : {}),
            ...(input.authors && input.authors.length > 0
              ? { authors: input.authors }
              : {}),
          }
        : {}),
    },
    twitter: {
      card: "summary_large_image",
      title: input.title,
      description,
      ...(images.length > 0
        ? { images: images.map((image) => ({ url: image.url, alt: image.alt })) }
        : {}),
    },
    robots:
      input.noIndex || IS_PREVIEW_DEPLOYMENT
        ? { index: false, follow: false }
        : undefined,
  };
}