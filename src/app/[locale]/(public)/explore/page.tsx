import type { Metadata } from "next";
import { cookies } from "next/headers";
import { Compass, Search } from "lucide-react";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { ACCESS_TOKEN_COOKIE } from "@/config/constants";
import { ROLE_PERMISSIONS } from "@/config/permissions";
import { verifyAccessToken } from "@/server/auth/jwt.service";
import { prisma } from "@/server/database/prisma";
import { listArticles, listBooks, listCategories } from "@/server/content/content.service";
import { buildPageMetadata } from "@/server/seo/metadata";
import { ArticleGrid } from "@/components/articles/article-grid";
import { BookCard } from "@/components/books/book-card";
import { cn } from "@/lib/utils";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";

type Search = Record<string, string | string[] | undefined>;

function single(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

/**
 * CHANGE (seo): data-driven description (live article + book counts, or the
 * selected topic's own work count). Search permutations are noindex.
 * Canonical + hreflang include the locale.
 */
export async function generateMetadata({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Search>;
}): Promise<Metadata> {
  const { locale } = await params;
  const sp = await searchParams;
  const t = await getTranslations({ locale, namespace: "seo" });
  const tNav = await getTranslations({ locale, namespace: "nav" });
  const q = single(sp.q)?.trim();
  const categorySlug = single(sp.category);

  if (q) {
    return buildPageMetadata({
      locale,
      title: tNav("explore"),
      description: t("searchDesc", {
        defaultValue: "Search results for “{query}” on Harbook.",
        query: q,
      }),
      path: "/explore",
      noIndex: true,
    });
  }

  if (categorySlug) {
    const category = await prisma.category.findUnique({
      where: { slug: categorySlug },
      select: {
        name: true,
        _count: {
          select: {
            articles: { where: { status: "PUBLISHED" } },
            books: { where: { status: "PUBLISHED" } },
          },
        },
      },
    });
    if (category) {
      return buildPageMetadata({
        locale,
        title: `${category.name} — ${tNav("explore")}`,
        description: t("exploreCategoryDesc", {
          defaultValue: "Explore {count} works in {category} on Harbook.",
          count: category._count.articles + category._count.books,
          category: category.name,
        }),
        path: "/explore",
      });
    }
  }

  const [articles, books] = await Promise.all([
    prisma.article.count({ where: { status: "PUBLISHED" } }),
    prisma.book.count({ where: { status: "PUBLISHED" } }),
  ]);

  return buildPageMetadata({
    locale,
    title: tNav("explore"),
    description: t("exploreDesc", {
      defaultValue:
        "Explore {articles} articles and {books} books on Harbook — filter by topic and access.",
      articles,
      books,
    }),
    path: "/explore",
  });
}

export default async function ExplorePage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Search>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const search = await searchParams;
  const q = single(search.q)?.trim() || undefined;
  const categorySlug = single(search.category) || undefined;
  const kind =
    single(search.kind) === "books"
      ? "books"
      : single(search.kind) === "articles"
        ? "articles"
        : "all";
  const sort = (single(search.sort) as "recent" | "popular" | "title" | "oldest") || "recent";

  const t = await getTranslations();
  const store = await cookies();
  const token = store.get(ACCESS_TOKEN_COOKIE)?.value;
  const session = token ? await verifyAccessToken(token) : null;
  const viewer = {
    userId: session?.sub ?? null,
    // FIX: spreading ROLE_PERMISSIONS[role] without a fallback threw
    // "undefined is not iterable" for any role missing from the static map
    // (new/custom roles), 500-ing the whole page. Same guard as /articles.
    permissions: session ? [...(ROLE_PERMISSIONS[session.role] ?? [])] : [],
  };

  const baseQuery = { page: 1, pageSize: 6, sort, order: "desc" as const, q, categorySlug };
  const [articles, books, categories] = await Promise.all([
    kind === "books" ? Promise.resolve(null) : listArticles(baseQuery, viewer),
    kind === "articles" ? Promise.resolve(null) : listBooks(baseQuery, viewer),
    listCategories(false),
  ]);

  const buildHref = (overrides: Record<string, string | undefined>) => {
    const next = new URLSearchParams();
    const merged = { q, category: categorySlug, kind, sort, ...overrides };
    for (const [key, value] of Object.entries(merged)) {
      if (value && value !== "all" && value !== "recent") next.set(key, value);
    }
    const qs = next.toString();
    return qs ? `/explore?${qs}` : "/explore";
  };

  const tabs = [
    { key: "all", label: t("common.viewAll") },
    { key: "articles", label: t("nav.articles") },
    { key: "books", label: t("nav.books") },
  ];

  const sorts = [
    { key: "recent", label: t("common.published") },
    { key: "popular", label: t("nav.analytics") },
    { key: "title", label: t("editor.draftTitle") },
  ];

  return (
    <div className="mx-auto max-w-[1400px] space-y-10 px-4 py-14 sm:px-6">
      <header className="space-y-5">
        <div className="flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-[hsl(var(--ink)/0.12)]">
            <Compass className="ink-text h-5 w-5" aria-hidden="true" />
          </span>
          <div>
            <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">{t("nav.explore")}</h1>
            <p className="text-sm text-muted-foreground">{t("common.searchPlaceholder")}</p>
          </div>
        </div>

        <form action="" method="get" className="relative max-w-xl">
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
          {categorySlug && <input type="hidden" name="category" value={categorySlug} />}
          {kind !== "all" && <input type="hidden" name="kind" value={kind} />}
          {sort !== "recent" && <input type="hidden" name="sort" value={sort} />}
        </form>

        <div className="flex flex-wrap items-center gap-2">
          {tabs.map((tab) => (
            <Link
              key={tab.key}
              href={buildHref({ kind: tab.key })}
              className={cn(
                "rounded-full border px-4 py-1.5 text-sm font-medium transition-colors",
                kind === tab.key
                  ? "border-transparent bg-primary text-primary-foreground"
                  : "bg-card text-muted-foreground hover:text-foreground",
              )}
            >
              {tab.label}
            </Link>
          ))}

          <span className="mx-2 hidden h-5 w-px bg-border sm:block" aria-hidden="true" />

          {sorts.map((option) => (
            <Link
              key={option.key}
              href={buildHref({ sort: option.key })}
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

        {categories.length > 0 && (
          <div className="no-scrollbar flex gap-2 overflow-x-auto pb-1">
            <Link
              href={buildHref({ category: undefined })}
              className={cn(
                "shrink-0 rounded-full border px-3 py-1 text-xs",
                !categorySlug
                  ? "border-[hsl(var(--ink)/0.5)] text-primary"
                  : "text-muted-foreground",
              )}
            >
              {t("common.viewAll")}
            </Link>
            {categories.slice(0, 14).map((category) => (
              <Link
                key={category.id}
                href={buildHref({ category: category.slug })}
                className={cn(
                  "shrink-0 rounded-full border px-3 py-1 text-xs",
                  categorySlug === category.slug
                    ? "border-[hsl(var(--ink)/0.5)] text-primary"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {category.name}
                <span className="ms-1.5 tabular-nums opacity-60">
                  {category.stats.articles + category.stats.books}
                </span>
              </Link>
            ))}
          </div>
        )}
      </header>

      {articles && (
        <section className="space-y-5">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-xl font-semibold tracking-tight">{t("nav.articles")}</h2>
            <Badge variant="secondary" className="tabular-nums">
              {articles.meta.total}
            </Badge>
          </div>
          <ArticleGrid articles={articles.items} locale={locale} featureFirst />
        </section>
      )}

      {books && (
        <section className="space-y-5">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-xl font-semibold tracking-tight">{t("nav.books")}</h2>
            <Badge variant="secondary" className="tabular-nums">
              {books.meta.total}
            </Badge>
          </div>
          {books.items.length > 0 ? (
            <div className="grid gap-5 lg:grid-cols-2 xl:grid-cols-3">
              {books.items.map((book) => (
                <BookCard key={book.id} book={book} locale={locale} className="reveal-on-scroll" />
              ))}
            </div>
          ) : (
            <p className="ink-card p-10 text-center text-sm text-muted-foreground">
              {t("editor.emptyDraftsDesc")}
            </p>
          )}
        </section>
      )}
    </div>
  );
}
