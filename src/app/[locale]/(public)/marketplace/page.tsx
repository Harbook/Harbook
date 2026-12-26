import type { Metadata } from "next";
import { cookies } from "next/headers";
import { Store, Sparkles } from "lucide-react";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { ACCESS_TOKEN_COOKIE } from "@/config/constants";
import { ROLE_PERMISSIONS } from "@/config/permissions";
import { verifyAccessToken } from "@/server/auth/jwt.service";
import { prisma } from "@/server/database/prisma";
import { listProducts } from "@/server/marketplace/product.service";
import { buildPageMetadata } from "@/server/seo/metadata";
import { MarketplaceBrowser } from "@/components/marketplace/marketplace-browser";
import type { MarketItem } from "@/components/marketplace";
import { EmptyState } from "@/components/shared/empty-state";
import { Badge } from "@/components/ui/badge";

type Search = Record<string, string | string[] | undefined>;

function single(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

const SORTS = ["popular", "recent", "price_asc", "price_desc"] as const;
type Sort = (typeof SORTS)[number];

function normalizeSort(value: string | undefined): Sort {
  return SORTS.includes(value as Sort) ? (value as Sort) : "popular";
}

/**
 * CHANGE (seo): the description now reports the live catalogue (active listings
 * split into books and articles) instead of one static subtitle repeated across
 * every sort permutation. Internal search (?q=) is noindex; sort permutations
 * consolidate on the base canonical.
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
  const tMarket = await getTranslations({ locale, namespace: "marketplace" });
  const q = single(sp.q)?.trim();

  if (q) {
    return buildPageMetadata({
      locale,
      title: tMarket("title"),
      description: t("searchDesc", {
        defaultValue: "Search results for “{query}” on Harbook.",
        query: q,
      }),
      path: "/marketplace",
      noIndex: true,
    });
  }

  const [total, books, articles] = await Promise.all([
    prisma.product.count({ where: { status: "ACTIVE" } }),
    prisma.product.count({ where: { status: "ACTIVE", type: "BOOK" } }),
    prisma.product.count({ where: { status: "ACTIVE", type: "ARTICLE" } }),
  ]);

  return buildPageMetadata({
    locale,
    title: tMarket("title"),
    description: t("marketplaceDesc", {
      defaultValue:
        "{total} titles for sale on the Harbook marketplace — {books} books and {articles} articles, bought directly from their authors.",
      total,
      books,
      articles,
    }),
    path: "/marketplace",
  });
}

export default async function MarketplacePage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Search>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const sp = await searchParams;
  const q = single(sp.q)?.trim() || undefined;
  const sort = normalizeSort(single(sp.sort));
  const page = Math.max(1, Number(single(sp.page) ?? 1) || 1);

  const t = await getTranslations();
  const store = await cookies();
  const token = store.get(ACCESS_TOKEN_COOKIE)?.value;
  const session = token ? await verifyAccessToken(token) : null;
  const viewer = {
    userId: session?.sub ?? null,
    // An unknown role must never crash the page by spreading undefined.
    permissions: session ? [...(ROLE_PERMISSIONS[session.role] ?? [])] : [],
  };

  const result = await listProducts({ page, pageSize: 12, q, sort, status: "ACTIVE" }, viewer);

  const buildHref = (nextSort: Sort) => {
    const params = new URLSearchParams();
    if (nextSort !== "popular") params.set("sort", nextSort);
    if (q) params.set("q", q);
    const qs = params.toString();
    return qs ? `/marketplace?${qs}` : "/marketplace";
  };

  const sortOptions: Array<{ key: Sort; label: string }> = [
    { key: "popular", label: t("marketplace.sort.popular") },
    { key: "recent", label: t("marketplace.sort.recent") },
    { key: "price_asc", label: t("marketplace.sort.priceAsc") },
    { key: "price_desc", label: t("marketplace.sort.priceDesc") },
  ];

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
            {t("marketplace.title")}
          </Badge>
          <h1 className="text-balance text-4xl font-bold tracking-tight sm:text-5xl">
            {t("marketplace.title")}
          </h1>
          <p className="max-w-2xl text-pretty leading-8 text-muted-foreground">
            {t("marketplace.subtitle")}
          </p>

          <div className="flex flex-wrap gap-2 border-t pt-5">
            {sortOptions.map((option) => (
              <Link
                key={option.key}
                href={buildHref(option.key)}
                aria-pressed={sort === option.key}
                className={`rounded-full px-4 py-1.5 text-sm font-medium transition-colors ${
                  sort === option.key
                    ? "bg-primary text-primary-foreground"
                    : "bg-card/70 text-muted-foreground hover:text-foreground"
                }`}
              >
                {option.label}
              </Link>
            ))}
          </div>
        </div>
      </header>

      {result.items.length === 0 ? (
        <EmptyState
          icon={Store}
          title={t("marketplace.empty")}
          description={t("marketplace.emptyDesc")}
        />
      ) : (
        <MarketplaceBrowser items={result.items as unknown as MarketItem[]} />
      )}
    </div>
  );
}
