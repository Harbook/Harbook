import type { Metadata } from "next";
import { cookies } from "next/headers";
import { Library, Sparkles } from "lucide-react";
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
import { EmptyState } from "@/components/shared/empty-state";
import { Badge } from "@/components/ui/badge";

type Search = Record<string, string | string[] | undefined>;

function single(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

/**
 * CHANGE (seo): the description now reports the real catalogue size (total
 * works, split into articles and books) or the selected topic's work count,
 * instead of a single static subtitle repeated across every filter.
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
  const tPub = await getTranslations({ locale, namespace: "publications" });
  const categorySlug = single(sp.category);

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
        title: `${category.name} — ${tPub("title")}`,
        description: t("publicationsCategoryDesc", {
          defaultValue: "{count} published works in {category} on Harbook.",
          count: category._count.articles + category._count.books,
          category: category.name,
        }),
        path: "/publications",
      });
    }
  }

  const [articles, books] = await Promise.all([
    prisma.article.count({ where: { status: "PUBLISHED" } }),
    prisma.book.count({ where: { status: "PUBLISHED" } }),
  ]);

  return buildPageMetadata({
    locale,
    title: tPub("title"),
    description: t("publicationsDesc", {
      defaultValue:
        "{count} published works on Harbook — {articles} articles and {books} books, free and premium.",
      count: articles + books,
      articles,
      books,
    }),
    path: "/publications",
  });
}

export default async function PublicationsPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Search>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const sp = await searchParams;
  const kind =
    single(sp.kind) === "books" ? "books" : single(sp.kind) === "articles" ? "articles" : "all";
  const categorySlug = single(sp.category) || undefined;
  const sort = (single(sp.sort) as "recent" | "popular" | "title") ?? "recent";

  const t = await getTranslations();
  const store = await cookies();
  const token = store.get(ACCESS_TOKEN_COOKIE)?.value;
  const session = token ? await verifyAccessToken(token) : null;
  const viewer = {
    userId: session?.sub ?? null,
    // FIX: same crash guard as /explore — an unknown role made
    // [...ROLE_PERMISSIONS[role]] throw and 500 the page.
    permissions: session ? [...(ROLE_PERMISSIONS[session.role] ?? [])] : [],
  };

  const query = { page: 1, pageSize: 12, sort, order: "desc" as const, categorySlug };
  const [articles, books, categories] = await Promise.all([
    kind === "books" ? Promise.resolve(null) : listArticles(query, viewer),
    kind === "articles" ? Promise.resolve(null) : listBooks(query, viewer),
    listCategories(false),
  ]);

  const total = (articles?.meta.total ?? 0) + (books?.meta.total ?? 0);

  const hrefFor = (overrides: Record<string, string | undefined>) => {
    const merged = { kind, category: categorySlug, sort, ...overrides };
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(merged)) {
      if (value && value !== "all" && value !== "recent") params.set(key, value);
    }
    const qs = params.toString();
    return qs ? `/publications?${qs}` : "/publications";
  };

  return (
    <div className="mx-auto max-w-[1400px] space-y-10 px-4 py-14 sm:px-6">
      <header className="relative isolate overflow-hidden rounded-xl border">
        <div className="aurora absolute inset-0 -z-10 opacity-70" aria-hidden="true" />
        <div className="grain absolute inset-0 -z-10" aria-hidden="true" />

        <div className="space-y-5 p-6 sm:p-10">
          <Badge
            variant="outline"
            className="gap-1.5 border-[hsl(var(--ink)/0.35)] bg-card/70 backdrop-blur"
          >
            <Sparkles className="amber-text h-3 w-3" aria-hidden="true" />
            {total.toLocaleString(locale)} {t("publications.works")}
          </Badge>
          <h1 className="text-balance text-4xl font-bold tracking-tight sm:text-5xl">
            {t("publications.title")}
          </h1>
          <p className="max-w-2xl text-pretty leading-8 text-muted-foreground">
            {t("publications.subtitle")}
          </p>

          <div className="flex flex-wrap gap-2 border-t pt-5">
            {(["all", "articles", "books"] as const).map((value) => (
              <Link
                key={value}
                href={hrefFor({ kind: value })}
                className={`rounded-full border px-4 py-1.5 text-sm font-medium transition-colors ${
                  kind === value
                    ? "border-transparent bg-primary text-primary-foreground"
                    : "bg-card/70 text-muted-foreground hover:text-foreground"
                }`}
              >
                {value === "all"
                  ? t("common.viewAll")
                  : value === "articles"
                    ? t("nav.articles")
                    : t("nav.books")}
              </Link>
            ))}

            <span className="mx-1 hidden h-6 w-px bg-border sm:block" />

            {(["recent", "popular", "title"] as const).map((value) => (
              <Link
                key={value}
                href={hrefFor({ sort: value })}
                className={`rounded-full px-3 py-1.5 text-xs font-medium transition-colors ${
                  sort === value
                    ? "bg-accent text-accent-foreground"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {t(`publications.sort.${value}`)}
              </Link>
            ))}
          </div>

          {categories.length > 0 && (
            <div className="no-scrollbar flex gap-2 overflow-x-auto pb-1">
              <Link
                href={hrefFor({ category: undefined })}
                className={`shrink-0 rounded-full border px-3 py-1 text-xs ${
                  !categorySlug
                    ? "border-[hsl(var(--ink)/0.5)] text-primary"
                    : "text-muted-foreground"
                }`}
              >
                {t("nav.categories")}
              </Link>
              {categories.slice(0, 16).map((category) => (
                <Link
                  key={category.id}
                  href={hrefFor({ category: category.slug })}
                  className={`shrink-0 rounded-full border px-3 py-1 text-xs ${
                    categorySlug === category.slug
                      ? "border-[hsl(var(--ink)/0.5)] text-primary"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {category.name}
                </Link>
              ))}
            </div>
          )}
        </div>
      </header>

      {total === 0 ? (
        <EmptyState
          icon={Library}
          title={t("publications.empty")}
          description={t("publications.emptyDesc")}
        />
      ) : (
        <div className="space-y-12">
          {articles && articles.items.length > 0 && (
            <section className="space-y-4">
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-xl font-semibold tracking-tight">{t("nav.articles")}</h2>
                <Link
                  href={`/articles${categorySlug ? `?category=${categorySlug}` : ""}`}
                  className="text-sm font-medium text-primary hover:underline"
                >
                  {t("common.viewAll")}
                </Link>
              </div>
              <ArticleGrid articles={articles.items} locale={locale} featureFirst />
            </section>
          )}

          {books && books.items.length > 0 && (
            <section className="space-y-4">
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-xl font-semibold tracking-tight">{t("nav.books")}</h2>
                <Link
                  href={`/books${categorySlug ? `?category=${categorySlug}` : ""}`}
                  className="text-sm font-medium text-primary hover:underline"
                >
                  {t("common.viewAll")}
                </Link>
              </div>
              <div className="grid gap-5 lg:grid-cols-2 xl:grid-cols-3">
                {books.items.map((book) => (
                  <BookCard key={book.id} book={book} locale={locale} />
                ))}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
