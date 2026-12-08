import type { Metadata } from "next";
import { cookies } from "next/headers";
import { BookOpen, ChevronLeft, ChevronRight, Search } from "lucide-react";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { ACCESS_TOKEN_COOKIE, DEFAULT_PAGE_SIZE } from "@/config/constants";
import { ROLE_PERMISSIONS } from "@/config/permissions";
import { verifyAccessToken } from "@/server/auth/jwt.service";
import { listBooks, listCategories } from "@/server/content/content.service";
import { BookCard } from "@/components/books/book-card";
import { EmptyState } from "@/components/shared/empty-state";
// import { Badge, Input } from "@/components/ui";
import { cn } from "@/lib/utils";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";

type Search = Record<string, string | string[] | undefined>;

function single(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "nav" });
  return { title: t("books") };
}

export default async function BooksPage({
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
  const authorId = single(search.authorId) || undefined;
  const access = single(search.access) as "FREE" | "PAID" | "SUBSCRIBERS" | undefined;
  const sort = (single(search.sort) as "recent" | "popular" | "title" | "oldest") || "recent";
  const page = Math.max(1, Number(single(search.page) ?? 1) || 1);

  const t = await getTranslations();
  const store = await cookies();
  const token = store.get(ACCESS_TOKEN_COOKIE)?.value;
  const session = token ? await verifyAccessToken(token) : null;
  const viewer = {
    userId: session?.sub ?? null,
    permissions: session ? [...ROLE_PERMISSIONS[session.role]] : [],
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
      if (value && value !== "recent" && !(key === "page" && value === "1")) next.set(key, value);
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
            {sort !== "recent" && <input type="hidden" name="sort" value={sort} />}
          </form>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {tiers.map((tier) => (
            <Link
              key={tier.label}
              href={buildHref({ access: tier.key, page: "1" })}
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
        <EmptyState
          icon={BookOpen}
          title={t("editor.emptyDrafts")}
          description={t("editor.emptyDraftsDesc")}
        />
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
