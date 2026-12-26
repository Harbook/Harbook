import type { Metadata } from "next";
import { cookies } from "next/headers";
import { ChevronLeft, ChevronRight, FileText, Search } from "lucide-react";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { ACCESS_TOKEN_COOKIE, DEFAULT_PAGE_SIZE } from "@/config/constants";
import { ROLE_PERMISSIONS } from "@/config/permissions";
import { verifyAccessToken } from "@/server/auth/jwt.service";
import { prisma } from "@/server/database/prisma";
import { listArticles, listCategories } from "@/server/content/content.service";
import { buildPageMetadata } from "@/server/seo/metadata";
import { ArticleGrid } from "@/components/articles/article-grid";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";

type Search_ = Record<string, string | string[] | undefined>;

function single(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

const SORTS = ["recent", "popular", "title", "oldest"] as const;
type Sort = (typeof SORTS)[number];

function normalizeSort(value: string | undefined): Sort {
  return SORTS.includes(value as Sort) ? (value as Sort) : "recent";
}

/**
 * CHANGE (seo): this page had a title ONLY, so Google reused the site-wide
 * tagline. The description is now generated from live data:
 *  - unfiltered → real published count + the three busiest topics,
 *  - ?category= → that category's name and its own article count,
 *  - ?q=        → an internal-search description AND noindex (Google asks us
 *                 not to index internal search result pages).
 * Canonical stays on the base path so filter permutations consolidate into
 * one indexable listing; hreflang pairs en/ar.
 */
export async function generateMetadata({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Search_>;
}): Promise<Metadata> {
  const { locale } = await params;
  const sp = await searchParams;
  const t = await getTranslations({ locale, namespace: "seo" });
  const tNav = await getTranslations({ locale, namespace: "nav" });
  const q = single(sp.q)?.trim();
  const categorySlug = single(sp.category);
  const separator = locale === "ar" ? "، " : ", ";

  if (q) {
    return buildPageMetadata({
      locale,
      title: tNav("articles"),
      description: t("searchDesc", {
        defaultValue: "Search results for “{query}” on Harbook.",
        query: q,
      }),
      path: "/articles",
      noIndex: true,
    });
  }

  if (categorySlug) {
    const category = await prisma.category.findUnique({
      where: { slug: categorySlug },
      select: {
        name: true,
        _count: { select: { articles: { where: { status: "PUBLISHED" } } } },
      },
    });
    if (category) {
      return buildPageMetadata({
        locale,
        title: `${category.name} — ${tNav("articles")}`,
        description: t("articlesCategoryDesc", {
          defaultValue: "Read {count} articles in {category} on Harbook.",
          count: category._count.articles,
          category: category.name,
        }),
        path: "/articles",
      });
    }
  }

  const [count, topCategories] = await Promise.all([
    prisma.article.count({ where: { status: "PUBLISHED" } }),
    prisma.category.findMany({
      where: { isActive: true, articles: { some: { status: "PUBLISHED" } } },
      take: 3,
      orderBy: { articles: { _count: "desc" } },
      select: { name: true },
    }),
  ]);

  return buildPageMetadata({
    locale,
    title: tNav("articles"),
    description: t("articlesDesc", {
      defaultValue: "{count} articles from independent writers on Harbook — {categories} and more.",
      count,
      categories: topCategories.map((c) => c.name).join(separator),
    }),
    path: "/articles",
  });
}

export default async function ArticlesPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Search_>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const search = await searchParams;
  const q = single(search.q)?.trim() || undefined;
  const categorySlug = single(search.category) || undefined;
  const authorId = single(search.authorId) || undefined;
  const tag = single(search.tag) || undefined;
  const access = single(search.access) as "FREE" | "PAID" | "SUBSCRIBERS" | undefined;
  const sort = normalizeSort(single(search.sort));
  const page = Math.max(1, Number(single(search.page) ?? 1) || 1);

  const t = await getTranslations();
  const store = await cookies();
  const token = store.get(ACCESS_TOKEN_COOKIE)?.value;
  const session = token ? await verifyAccessToken(token) : null;
  const viewer = {
    userId: session?.sub ?? null,
    // An unknown role must never crash the page by spreading undefined.
    permissions: session ? [...(ROLE_PERMISSIONS[session.role] ?? [])] : [],
  };

  const [result, categories] = await Promise.all([
    listArticles(
      {
        page,
        pageSize: DEFAULT_PAGE_SIZE,
        sort,
        order: "desc",
        q,
        categorySlug,
        authorId,
        tag,
        access,
      },
      viewer,
    ),
    listCategories(false),
  ]);

  /**
   * Only the default sort and the first page are omitted from the URL. Skipping
   * any value equal to "recent" used to silently drop a search query that
   * happened to be that word.
   */
  const buildHref = (overrides: Record<string, string | undefined>) => {
    const merged = {
      q,
      category: categorySlug,
      authorId,
      tag,
      access,
      sort,
      page: String(page),
      ...overrides,
    };
    const next = new URLSearchParams();
    for (const [key, value] of Object.entries(merged)) {
      if (!value) continue;
      if (key === "sort" && value === "recent") continue;
      if (key === "page" && value === "1") continue;
      next.set(key, value);
    }
    const qs = next.toString();
    return qs ? `/articles?${qs}` : "/articles";
  };

  const sorts: Array<{ key: Sort; label: string }> = [
    { key: "recent", label: t("common.sortRecent") },
    { key: "popular", label: t("common.sortPopular") },
    { key: "title", label: t("common.sortTitle") },
    { key: "oldest", label: t("common.sortOldest") },
  ];

  const tiers = [
    { key: undefined, label: t("common.viewAll") },
    { key: "FREE", label: t("common.free") },
    { key: "PAID", label: t("common.paid") },
    { key: "SUBSCRIBERS", label: t("common.subscribersOnly") },
  ];

  return (
    <div className="mx-auto max-w-[1400px] space-y-10 px-4 py-14 sm:px-6">
      <header className="space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-[hsl(var(--vermillion)/0.12)]">
              <FileText className="vermillion-text h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">{t("nav.articles")}</h1>
              <p className="text-sm text-muted-foreground">
                {t("profile.publishedArticles", { count: result.meta.total })}
              </p>
            </div>
          </div>

          <form action="" method="get" className="relative w-full max-w-sm">
            <Search
              className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              name="q"
              defaultValue={q ?? ""}
              placeholder={t("common.searchPlaceholder")}
              aria-label={t("common.search")}
              className="ps-9"
            />
            {/* Preserve the active filters across a new search. */}
            {categorySlug && <input type="hidden" name="category" value={categorySlug} />}
            {authorId && <input type="hidden" name="authorId" value={authorId} />}
            {tag && <input type="hidden" name="tag" value={tag} />}
            {access && <input type="hidden" name="access" value={access} />}
            {sort !== "recent" && <input type="hidden" name="sort" value={sort} />}
          </form>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {tiers.map((tier) => (
            <Link
              key={tier.key ?? "all"}
              href={buildHref({ access: tier.key, page: "1" })}
              aria-pressed={access === tier.key}
              className={cn(
                "rounded-full border px-4 py-1.5 text-sm font-medium transition-colors",
                access === tier.key
                  ? "border-transparent bg-primary text-primary-foreground"
                  : "bg-card text-muted-foreground hover:text-foreground",
              )}
            >
              {tier.label}
            </Link>
          ))}

          <span className="mx-1 hidden h-5 w-px bg-border sm:block" aria-hidden="true" />

          {sorts.map((option) => (
            <Link
              key={option.key}
              href={buildHref({ sort: option.key, page: "1" })}
              aria-pressed={sort === option.key}
              className={cn(
                "rounded-full px-3 py-1.5 text-xs font-medium transition-colors",
                sort === option.key
                  ? "bg-accent text-accent-foreground"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {option.label}
            </Link>
          ))}
        </div>

        <div className="no-scrollbar flex gap-2 overflow-x-auto pb-1">
          <Link
            href={buildHref({ category: undefined, page: "1" })}
            className={cn(
              "shrink-0 rounded-full border px-3 py-1 text-xs",
              !categorySlug ? "border-[hsl(var(--ink)/0.5)] text-primary" : "text-muted-foreground",
            )}
          >
            {t("nav.categories")}
          </Link>
          {categories.map((category) => (
            <Link
              key={category.id}
              href={buildHref({ category: category.slug, page: "1" })}
              className={cn(
                "shrink-0 rounded-full border px-3 py-1 text-xs",
                categorySlug === category.slug
                  ? "border-[hsl(var(--ink)/0.5)] text-primary"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {category.name}
              <span className="ms-1.5 tabular-nums opacity-60">{category.stats.articles}</span>
            </Link>
          ))}
        </div>

        {(authorId || tag) && (
          <div className="flex flex-wrap items-center gap-2">
            {tag && <Badge variant="outline">#{tag}</Badge>}
            {authorId && <Badge variant="secondary">{t("nav.authors")}</Badge>}
            <Link href="/articles" className="text-xs font-medium text-primary hover:underline">
              {t("common.viewAll")}
            </Link>
          </div>
        )}
      </header>

      <ArticleGrid articles={result.items} locale={locale} featureFirst={page === 1 && !q} />

      {result.meta.totalPages > 1 && (
        <nav className="flex items-center justify-center gap-3 pt-4">
          <Link
            href={buildHref({ page: String(Math.max(1, page - 1)) })}
            aria-disabled={page <= 1}
            className={cn(
              "inline-flex h-10 items-center gap-1.5 rounded-lg border px-4 text-sm font-medium",
              page <= 1 ? "pointer-events-none opacity-40" : "hover:bg-accent",
            )}
          >
            <ChevronLeft className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
            {t("common.previous")}
          </Link>
          <span className="text-sm tabular-nums text-muted-foreground">
            {page} / {result.meta.totalPages}
          </span>
          <Link
            href={buildHref({ page: String(Math.min(result.meta.totalPages, page + 1)) })}
            aria-disabled={page >= result.meta.totalPages}
            className={cn(
              "inline-flex h-10 items-center gap-1.5 rounded-lg border px-4 text-sm font-medium",
              page >= result.meta.totalPages ? "pointer-events-none opacity-40" : "hover:bg-accent",
            )}
          >
            {t("common.next")}
            <ChevronRight className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
          </Link>
        </nav>
      )}
    </div>
  );
}
