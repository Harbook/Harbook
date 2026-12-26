import type { Metadata } from "next";
import { ChevronLeft, ChevronRight, Search, Users } from "lucide-react";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { DEFAULT_PAGE_SIZE } from "@/config/constants";
import { prisma } from "@/server/database/prisma";
import { listPublicAuthors } from "@/server/users/profile.service";
import { buildPageMetadata } from "@/server/seo/metadata";
import { ProfileCard } from "@/components/profile/profile-card";
import { EmptyState } from "@/components/shared/empty-state";
import { Input } from "@/components/ui/input";

type Search_ = Record<string, string | string[] | undefined>;

function single(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

const SORTS = ["recent", "followers", "name"] as const;
type Sort = (typeof SORTS)[number];

function normalizeSort(value: string | undefined): Sort {
  return SORTS.includes(value as Sort) ? (value as Sort) : "recent";
}

/**
 * CHANGE (seo): the description used to call directoryDesc with a HARD-CODED
 * count of 0, so every locale advertised "0 authors". It now counts real
 * publishing accounts (ACTIVE users with at least one published article or
 * book). Author search permutations are noindex; canonical + hreflang include
 * the locale.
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

  if (q) {
    return buildPageMetadata({
      locale,
      title: tNav("authors"),
      description: t("searchDesc", {
        defaultValue: "Search results for “{query}” on Harbook.",
        query: q,
      }),
      path: "/authors",
      noIndex: true,
    });
  }

  const count = await prisma.user.count({
    where: {
      status: "ACTIVE",
      OR: [
        { articles: { some: { status: "PUBLISHED" } } },
        { books: { some: { status: "PUBLISHED" } } },
      ],
    },
  });

  return buildPageMetadata({
    locale,
    title: tNav("authors"),
    description: t("authorsDesc", {
      defaultValue:
        "Discover {count} writers and creators publishing on Harbook. Follow your favourites and read their work.",
      count,
    }),
    path: "/authors",
  });
}

export default async function AuthorsPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Search_>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const sp = await searchParams;
  const q = single(sp.q)?.trim() || undefined;
  const sort = normalizeSort(single(sp.sort));
  const page = Math.max(1, Number(single(sp.page) ?? 1) || 1);

  const t = await getTranslations();
  const result = await listPublicAuthors({
    page,
    pageSize: DEFAULT_PAGE_SIZE,
    q,
    sort,
    order: "desc",
  });

  const hrefFor = (nextPage: number, nextSort: Sort = sort) => {
    const search = new URLSearchParams();
    if (q) search.set("q", q);
    if (nextSort !== "recent") search.set("sort", nextSort);
    if (nextPage > 1) search.set("page", String(nextPage));
    const qs = search.toString();
    return qs ? `/authors?${qs}` : "/authors";
  };

  const sortLabel: Record<Sort, string> = {
    recent: t("authors.sortRecent"),
    followers: t("authors.sortFollowers"),
    name: t("authors.sortName"),
  };

  return (
    <div className="mx-auto max-w-[1200px] space-y-8 px-4 py-14 sm:px-6">
      <header className="space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-[hsl(var(--teal)/0.14)]">
              <Users className="teal-text h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">{t("nav.authors")}</h1>
              <p className="text-sm text-muted-foreground">
                {t("authors.directoryDesc", { count: result.meta.total })}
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
              placeholder={t("authors.searchPlaceholder")}
              aria-label={t("common.search")}
              className="ps-9"
            />
            {sort !== "recent" && <input type="hidden" name="sort" value={sort} />}
          </form>
        </div>

        <div
          className="flex flex-wrap items-center gap-2"
          role="group"
          aria-label={t("authors.sortLabel")}
        >
          {SORTS.map((value) => (
            <Link
              key={value}
              href={hrefFor(1, value)}
              aria-pressed={sort === value}
              className={`inline-flex h-8 items-center rounded-full border px-3 text-xs font-medium transition-colors ${
                sort === value
                  ? "border-primary bg-primary/10 text-primary"
                  : "text-muted-foreground hover:bg-accent"
              }`}
            >
              {sortLabel[value]}
            </Link>
          ))}
        </div>

        <div className="rule-line h-px w-full" aria-hidden="true" />
      </header>

      {result.items.length === 0 ? (
        <EmptyState icon={Users} title={t("authors.empty")} description={t("authors.emptyDesc")} />
      ) : (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {result.items.map((author) => (
            <ProfileCard key={author.id} profile={author} />
          ))}
        </div>
      )}

      {result.meta.totalPages > 1 && (
        <nav className="flex items-center justify-center gap-3 pt-2">
          <Link
            href={hrefFor(Math.max(1, page - 1))}
            className={`inline-flex h-10 items-center gap-1.5 rounded-lg border px-4 text-sm font-medium ${
              page <= 1 ? "pointer-events-none opacity-40" : "hover:bg-accent"
            }`}
          >
            <ChevronLeft className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
            {t("common.previous")}
          </Link>
          <span className="text-sm tabular-nums text-muted-foreground">
            {page} / {result.meta.totalPages}
          </span>
          <Link
            href={hrefFor(Math.min(result.meta.totalPages, page + 1))}
            className={`inline-flex h-10 items-center gap-1.5 rounded-lg border px-4 text-sm font-medium ${
              page >= result.meta.totalPages ? "pointer-events-none opacity-40" : "hover:bg-accent"
            }`}
          >
            {t("common.next")}
            <ChevronRight className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
          </Link>
        </nav>
      )}
    </div>
  );
}
