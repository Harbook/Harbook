import type { Metadata } from "next";
import { cookies } from "next/headers";
import { Store, Sparkles } from "lucide-react";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { ACCESS_TOKEN_COOKIE } from "@/config/constants";
import { ROLE_PERMISSIONS } from "@/config/permissions";
import { verifyAccessToken } from "@/server/auth/jwt.service";
import { listProducts } from "@/server/marketplace/product.service";
import { ItemGrid, type MarketItem } from "@/components/marketplace";
// import { Badge } from "@/components/ui";
import { EmptyState } from "@/components/shared/empty-state";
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
  const t = await getTranslations({ locale, namespace: "marketplace" });
  return { title: t("title"), description: t("subtitle") };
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
  const sort = (single(sp.sort) as "recent" | "popular" | "price_asc" | "price_desc") ?? "popular";
  const page = Math.max(1, Number(single(sp.page) ?? 1) || 1);

  const t = await getTranslations();
  const store = await cookies();
  const token = store.get(ACCESS_TOKEN_COOKIE)?.value;
  const session = token ? await verifyAccessToken(token) : null;
  const viewer = {
    userId: session?.sub ?? null,
    permissions: session ? [...ROLE_PERMISSIONS[session.role]] : [],
  };

  const result = await listProducts({ page, pageSize: 12, q, sort, status: "ACTIVE" }, viewer);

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
            {[
              { key: "popular", label: t("marketplace.sort.popular") },
              { key: "recent", label: t("marketplace.sort.recent") },
              { key: "price_asc", label: t("marketplace.sort.priceAsc") },
              { key: "price_desc", label: t("marketplace.sort.priceDesc") },
            ].map((option) => (
              <Link
                key={option.key}
                href={`/marketplace?sort=${option.key}${q ? `&q=${encodeURIComponent(q)}` : ""}`}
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
        <ItemGrid
          items={result.items as unknown as MarketItem[]}
          onPreview={(item) => {
            console.log("preview", item);
          }}
        />
      )}
    </div>
  );
}
