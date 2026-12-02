import type { Metadata } from "next";
import { ChevronLeft, ChevronRight, Search, Users } from "lucide-react";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { DEFAULT_PAGE_SIZE } from "@/config/constants";
import { listPublicAuthors } from "@/server/users/profile.service";
// import { Avatar, Badge, Card, CardContent, Input } from "@/components/ui";
import { EmptyState } from "@/components/shared/empty-state";
import { formatCompact } from "@/lib/format";
import { truncate } from "@/lib/utils";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import { Avatar } from "@/components/ui/avatar";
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
  return { title: t("authors") };
}

export default async function AuthorsPage({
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
  const page = Math.max(1, Number(single(sp.page) ?? 1) || 1);

  const t = await getTranslations();
  const result = await listPublicAuthors({ page, pageSize: DEFAULT_PAGE_SIZE, q, order: "desc" });

  const hrefFor = (nextPage: number) => {
    const params = new URLSearchParams();
    if (q) params.set("q", q);
    if (nextPage > 1) params.set("page", String(nextPage));
    const qs = params.toString();
    return qs ? `/authors?${qs}` : "/authors";
  };

  return (
    <div className="mx-auto max-w-[1200px] space-y-8 px-4 py-14 sm:px-6">
      <header className="space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-[hsl(var(--teal)/0.14)]">
              <Users className="h-5 w-5 teal-text" aria-hidden="true" />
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
          </form>
        </div>
        <div className="h-px w-full rule-line" aria-hidden="true" />
      </header>

      {result.items.length === 0 ? (
        <EmptyState
          icon={Users}
          title={t("authors.empty")}
          description={t("authors.emptyDesc")}
        />
      ) : (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {result.items.map((author) => (
            <Link key={author.id} href={`/authors/${author.username}`} className="group">
              <Card className="ink-card ink-card-hover grain h-full">
                <CardContent className="space-y-4 p-6">
                  <div className="flex items-start gap-3">
                    <Avatar
                      src={author.avatarUrl}
                      name={author.name ?? author.username}
                      size="lg"
                      className="ring-2 ring-border transition-all group-hover:ring-[hsl(var(--ink)/0.4)]"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-base font-semibold tracking-tight">
                        {author.name ?? author.username}
                      </p>
                      <p className="truncate text-xs text-muted-foreground">@{author.username}</p>
                    </div>
                  </div>

                  {author.bio && (
                    <p className="text-pretty text-xs leading-6 text-muted-foreground">
                      {truncate(author.bio, 130)}
                    </p>
                  )}

                  <div className="flex flex-wrap gap-2 border-t pt-3">
                    <Badge variant="outline" className="text-[10px] tabular-nums">
                      {author.stats.articles} {t("common.articles")}
                    </Badge>
                    <Badge variant="outline" className="text-[10px] tabular-nums">
                      {author.stats.books} {t("common.books")}
                    </Badge>
                    <Badge variant="secondary" className="text-[10px] tabular-nums">
                      {formatCompact(author.stats.followers, locale)} {t("common.followers")}
                    </Badge>
                  </div>
                </CardContent>
              </Card>
            </Link>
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