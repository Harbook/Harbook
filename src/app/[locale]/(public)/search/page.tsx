import type { Metadata } from "next";
import { Search as SearchIcon } from "lucide-react";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { search, type SearchScope } from "@/server/search/search.service";
import { buildPageMetadata } from "@/server/seo/metadata";
import { SearchInput } from "@/components/search/search-input";
import { ArticleCard, type ArticleCardData } from "@/components/articles/article-card";
import { BookCard, type BookCardData } from "@/components/books/book-card";
import { EmptyState } from "@/components/shared/empty-state";
import { formatCompact, formatCurrency } from "@/lib/format";
import { Link } from "@/i18n/navigation";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Avatar } from "@/components/ui/avatar";

type SearchParams = Record<string, string | string[] | undefined>;

function single(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

/**
 * CHANGE (seo): stays noindex (internal search results must never be indexed),
 * but now carries a real description — the query itself when present — plus a
 * locale-aware canonical instead of inheriting the site tagline. The search
 * service is NOT called here: it runs once in the page body only.
 */
export async function generateMetadata({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<SearchParams>;
}): Promise<Metadata> {
  const { locale } = await params;
  const sp = await searchParams;
  const t = await getTranslations({ locale, namespace: "seo" });
  const tSearch = await getTranslations({ locale, namespace: "search" });
  const q = single(sp.q)?.trim();

  return buildPageMetadata({
    locale,
    title: tSearch("title"),
    description: q
      ? t("searchDesc", {
          defaultValue: "Search results for “{query}” on Harbook.",
          query: q,
        })
      : t("searchPageDesc", {
          defaultValue:
            "Search Harbook — find articles, books, authors and marketplace titles in one place.",
        }),
    path: "/search",
    noIndex: true,
  });
}

export default async function SearchPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<SearchParams>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const sp = await searchParams;
  const q = single(sp.q)?.trim() ?? "";
  const scope = (single(sp.scope) as SearchScope) ?? "all";
  const page = Math.max(1, Number(single(sp.page) ?? 1) || 1);

  const t = await getTranslations();

  const results = q.length >= 2 ? await search({ q, scope, page, pageSize: 12 }) : null;

  const scopes: Array<{ key: SearchScope; label: string }> = [
    { key: "all", label: t("search.all") },
    { key: "articles", label: t("nav.articles") },
    { key: "books", label: t("nav.books") },
    { key: "authors", label: t("nav.authors") },
    { key: "products", label: t("nav.marketplace") },
  ];

  return (
    <div className="mx-auto max-w-6xl space-y-8 px-4 py-14 sm:px-6">
      <header className="space-y-5">
        <div className="flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-[hsl(var(--ink)/0.12)]">
            <SearchIcon className="ink-text h-5 w-5" aria-hidden="true" />
          </span>
          <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">{t("search.title")}</h1>
        </div>

        <SearchInput defaultValue={q} autoFocus className="max-w-2xl" />

        {results && (
          <div className="flex flex-wrap gap-2">
            {scopes.map((s) => (
              <Link
                key={s.key}
                href={`/search?q=${encodeURIComponent(q)}&scope=${s.key}`}
                className={`rounded-full px-4 py-1.5 text-sm font-medium transition-colors ${
                  scope === s.key
                    ? "bg-primary text-primary-foreground"
                    : "bg-secondary text-muted-foreground hover:text-foreground"
                }`}
              >
                {s.label}
              </Link>
            ))}
          </div>
        )}
      </header>

      {!results ? (
        <EmptyState
          icon={SearchIcon}
          title={t("search.empty")}
          description={t("search.emptyDesc")}
        />
      ) : results.totalAcross === 0 ? (
        <EmptyState
          icon={SearchIcon}
          title={t("search.noResults")}
          description={t("search.noResultsDesc")}
        />
      ) : (
        <div className="space-y-10">
          {results.articles && results.articles.items.length > 0 && (
            <section className="space-y-4">
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-xl font-semibold tracking-tight">{t("nav.articles")}</h2>
                <Badge variant="secondary" className="tabular-nums">
                  {formatCompact(results.articles.total, locale)}
                </Badge>
              </div>
              <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                {results.articles.items.map((article) => (
                  <ArticleCard
                    key={article.id}
                    article={article as unknown as ArticleCardData}
                    locale={locale}
                  />
                ))}
              </div>
            </section>
          )}

          {results.books && results.books.items.length > 0 && (
            <section className="space-y-4">
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-xl font-semibold tracking-tight">{t("nav.books")}</h2>
                <Badge variant="secondary" className="tabular-nums">
                  {formatCompact(results.books.total, locale)}
                </Badge>
              </div>
              <div className="grid gap-5 lg:grid-cols-2">
                {results.books.items.map((book) => (
                  <BookCard key={book.id} book={book as unknown as BookCardData} locale={locale} />
                ))}
              </div>
            </section>
          )}

          {results.authors && results.authors.items.length > 0 && (
            <section className="space-y-4">
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-xl font-semibold tracking-tight">{t("nav.authors")}</h2>
                <Badge variant="secondary" className="tabular-nums">
                  {formatCompact(results.authors.total, locale)}
                </Badge>
              </div>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {results.authors.items.map((author) => (
                  <Link key={author.id} href={`/authors/${author.username}`}>
                    <Card className="ink-card-hover h-full">
                      <CardContent className="flex items-center gap-3 p-4">
                        <Avatar
                          src={author.avatarUrl}
                          name={author.name ?? author.username}
                          size="md"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="truncate font-medium">{author.name ?? author.username}</p>
                          <p className="truncate text-xs text-muted-foreground">
                            @{author.username}
                          </p>
                          <div className="mt-1 flex gap-2 text-[11px] text-muted-foreground">
                            <span className="tabular-nums">
                              {author.articleCount} {t("common.articles")}
                            </span>
                            <span className="tabular-nums">
                              {author.bookCount} {t("common.books")}
                            </span>
                          </div>
                        </div>
                      </CardContent>
                    </Card>
                  </Link>
                ))}
              </div>
            </section>
          )}

          {results.products && results.products.items.length > 0 && (
            <section className="space-y-4">
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-xl font-semibold tracking-tight">{t("nav.marketplace")}</h2>
                <Badge variant="secondary" className="tabular-nums">
                  {formatCompact(results.products.total, locale)}
                </Badge>
              </div>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {results.products.items.map((product) => (
                  <Link
                    key={product.id}
                    href={
                      product.targetType === "BOOK"
                        ? `/books/${product.targetSlug}`
                        : `/articles/${product.targetSlug}`
                    }
                  >
                    <Card className="ink-card-hover h-full">
                      <CardContent className="space-y-2 p-4">
                        <Badge variant="outline" className="text-[10px]">
                          {product.targetType}
                        </Badge>
                        <p className="line-clamp-2 font-medium">{product.title}</p>
                        <p className="teal-text text-sm font-semibold tabular-nums">
                          {formatCurrency(product.priceCents, product.currencyCode, locale)}
                        </p>
                      </CardContent>
                    </Card>
                  </Link>
                ))}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
