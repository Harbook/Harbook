import type { MetadataRoute } from "next";
import { prisma } from "@/server/database/prisma";
import { routing } from "@/i18n/routing";
import { SITE_URL } from "@/config/site";

export const dynamic = "force-dynamic";

/**
 * CHANGE (seo): three fixes.
 * 1. localePrefix is "always" — every non-locale URL 307-redirects. The old
 *    sitemap listed ONLY redirecting URLs; now it lists the real canonical
 *    /en/... and /ar/... pages.
 * 2. Each entry carries hreflang alternates (en, ar, x-default→en) so Google
 *    pairs the language variants instead of treating them as duplicates.
 * 3. A DB outage no longer 500s the sitemap — static entries always ship.
 * /stories is intentionally excluded: 24-hour ephemeral content has no
 * lasting index value. /search is excluded (internal search results).
 */
function localizedEntries(
  path: string,
  changeFrequency: MetadataRoute.Sitemap[number]["changeFrequency"],
  priority: number,
  lastModified: Date = new Date(),
): MetadataRoute.Sitemap {
  const languages: Record<string, string> = {
    "x-default": `${SITE_URL}/${routing.defaultLocale}${path}`,
  };
  for (const locale of routing.locales) {
    languages[locale] = `${SITE_URL}/${locale}${path}`;
  }
  return routing.locales.map((locale) => ({
    url: `${SITE_URL}/${locale}${path}`,
    lastModified,
    changeFrequency,
    priority,
    alternates: { languages },
  }));
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const staticPages: MetadataRoute.Sitemap = [
    ...localizedEntries("", "daily", 1),
    ...localizedEntries("/posts", "daily", 0.9),
    ...localizedEntries("/explore", "daily", 0.9),
    ...localizedEntries("/articles", "daily", 0.8),
    ...localizedEntries("/books", "daily", 0.8),
    ...localizedEntries("/marketplace", "daily", 0.8),
    ...localizedEntries("/publications", "daily", 0.8),
    ...localizedEntries("/authors", "weekly", 0.7),
    ...localizedEntries("/categories", "weekly", 0.7),
    ...localizedEntries("/pricing", "monthly", 0.6),
    ...localizedEntries("/about", "monthly", 0.5),
    ...localizedEntries("/contact", "monthly", 0.5),
  ];

  try {
    const [articles, books, authors, categories] = await Promise.all([
      prisma.article.findMany({
        where: { status: "PUBLISHED" },
        select: { slug: true, updatedAt: true },
      }),
      prisma.book.findMany({
        where: { status: "PUBLISHED" },
        select: { slug: true, updatedAt: true },
      }),
      prisma.user.findMany({
        where: { status: "ACTIVE" },
        select: { username: true, updatedAt: true },
      }),
      prisma.category.findMany({
        where: { isActive: true },
        select: { slug: true, updatedAt: true },
      }),
    ]);

    return [
      ...staticPages,
      ...articles.flatMap((a) =>
        localizedEntries(`/articles/${a.slug}`, "weekly", 0.8, a.updatedAt),
      ),
      ...books.flatMap((b) =>
        localizedEntries(`/books/${b.slug}`, "weekly", 0.8, b.updatedAt),
      ),
      ...authors.flatMap((u) =>
        localizedEntries(`/authors/${u.username}`, "weekly", 0.7, u.updatedAt),
      ),
      ...categories.flatMap((c) =>
        localizedEntries(`/categories/${c.slug}`, "monthly", 0.6, c.updatedAt),
      ),
    ];
  } catch {
    // Resilient: a sleeping database must not take the sitemap down.
    return staticPages;
  }
}