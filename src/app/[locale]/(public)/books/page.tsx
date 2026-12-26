import type { Metadata } from "next";
import { cookies } from "next/headers";
import { BookOpen, ChevronLeft, ChevronRight, Search } from "lucide-react";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { ACCESS_TOKEN_COOKIE, DEFAULT_PAGE_SIZE } from "@/config/constants";
import { ROLE_PERMISSIONS } from "@/config/permissions";
import { verifyAccessToken } from "@/server/auth/jwt.service";
import { prisma } from "@/server/database/prisma";
import { listBooks, listCategories } from "@/server/content/content.service";
import { buildPageMetadata } from "@/server/seo/metadata";
import { BookCard } from "@/components/books/book-card";
import { EmptyState } from "@/components/shared/empty-state";
import { cn } from "@/lib/utils";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";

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
 * CHANGE (seo): title-only metadata replaced with a data-driven description
 * (published book count + busiest topics, or the selected category's own
 * count). Internal search permutations are noindex. Canonical + hreflang now
 * include the locale, so the canonical no longer points at a redirect.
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
      title: tNav("books"),
      description: t("searchDesc", {
        defaultValue: "Search results for “{query}” on Harbook.",
        query: q,
      }),
      path: "/books",
      noIndex: true,
    });
  }

  if (categorySlug) {
    const category = await prisma.category.findUnique({
      where: { slug: categorySlug },
      select: {
        name: true,
        _count: { select: { books: { where: { status: "PUBLISHED" } } } },
      },
    });
    if (category) {
      return buildPageMetadata({
        locale,
        title: `${category.name} — ${tNav("books")}`,
        description: t("booksCategoryDesc", {
          defaultValue: "Browse {count} books in {category} on Harbook.",
          count: category._count.books,
          category: category.name,
        }),
        path: "/books",
      });
    }
  }

  const [count, topCategories] = await Promise.all([
    prisma.book.count({ where: { status: "PUBLISHED" } }),
    prisma.category.findMany({
      where: { isActive: true, books: { some: { status: "PUBLISHED" } } },
      take: 3,
      orderBy: { books: { _count: "desc" } },
      select: { name: true },
    }),
  ]);

  return buildPageMetadata({
    locale,
    title: tNav("books"),
    description: t("booksDesc", {
      defaultValue: "{count} books by independent authors on Harbook — {categories} and more.",
      count,
      categories: topCategories.map((c) => c.name).join(separator),
    }),
    path: "/books",
  });
}

export default async function BooksPage({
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
  const access = single(search.access) as "FREE" | "PAID" | "SUBSCRIBERS" | undefined;
  const sort = normalizeSort(single(search.sort));
  const page = Math.max(1, Number(single(search.page) ?? 1) || 1);

  const t = await getTranslations();
  const store = await cookies();
  const token = store.get(ACCESS_TOKEN_COOKIE)?.value;
  const session = token ? await verifyAccessToken(token) : null;
  const viewer = {
    userId: session?.sub ?? null,
    permissions: session ? [...(ROLE_PERMISSIONS[session.role] ?? [])] : [],
  };

  const [result, categories] = await Promise.all([
    listBooks(
      { page, pageSize: DEFAULT_PAGE_SIZE, sort, order: "desc", q, categorySlug, authorId, access },
      viewer,
    ),
    listCategories(false),
  ]);

  const buildHref = (overrides: Record<string, string | undefined>) => {
    const merged = {
      q,
      category: categorySlug,
      authorId,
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
    return qs ? `/books?${qs}` : "/books";
  };

  const tiers = [
    { key: undefined, label: t("common.viewAll") },
    { key: "FREE", label: t("common.free") },
    { key: "PAID", label: t("common.paid") },
    { key: "SUBSCRIBERS", label: t("common.subscribersOnly") },
  ];

  const sorts: Array<{ key: Sort; label: string }> = [
    { key: "recent", label: t("common.sortRecent") },
    { key: "popular", label: t("common.sortPopular") },
    { key: "title", label: t("common.sortTitle") },
    { key: "oldest", label: t("common.sortOldest") },
  ];

  return (
    <div className="mx-auto max-w-[1400px] space-y-10 px-4 py-14 sm:px-6">
      <header className="space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-[hsl(var(--teal)/0.14)]">
              <BookOpen className="teal-text h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">{t("nav.books")}</h1>
              <p className="text-sm text-muted-foreground">
                {t("profile.publishedBooks", { count: result.meta.total })}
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
            {categorySlug && <input type="hidden" name="category" value={categorySlug} />}
            {authorId && <input type="hidden" name="authorId" value={authorId} />}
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
              <span className="ms-1.5 tabular-nums opacity-60">{category.stats.books}</span>
            </Link>
          ))}
        </div>
      </header>

      {result.items.length === 0 ? (
        <EmptyState icon={BookOpen} title={t("books.empty")} description={t("books.emptyDesc")} />
      ) : (
        <div className="grid gap-5 lg:grid-cols-2 xl:grid-cols-3">
          {result.items.map((book) => (
            <BookCard key={book.id} book={book} locale={locale} className="reveal-on-scroll" />
          ))}
        </div>
      )}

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
          <Badge variant="secondary" className="tabular-nums">
            {page} / {result.meta.totalPages}
          </Badge>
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
