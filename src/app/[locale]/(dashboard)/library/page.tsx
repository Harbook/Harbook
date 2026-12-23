"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useLocale, useTranslations } from "next-intl";
import { BookOpen, ExternalLink, FileText, Library as LibraryIcon, Search } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { api } from "@/lib/api-client";
// import { Avatar, Badge, Button, Card, CardContent, Input } from "@/components/ui";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { LoadingState } from "@/components/shared/loading-state";
import { ErrorState } from "@/components/shared/error-state";
import { useDebounce } from "@/hooks/use-debounce";
import { formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Avatar } from "@/components/ui/avatar";
import { LibraryDownloadButton } from "@/components/library/library-download-button";

interface LibraryItem {
  id: string;
  type: "ARTICLE" | "BOOK";
  targetType: "ARTICLE" | "BOOK";
  targetId: string;
  downloadable?: boolean;
  downloadFormats?: string[];
  title: string;
  slug: string;
  coverImageUrl: string | null;
  wordCount: number;
  authorName: string | null;
  authorUsername: string;
  authorAvatar: string | null;
  source: "purchased" | "subscription" | "free" | "granted";
  orderNumber: string | null;
  planName: string | null;
  grantedAt: string;
  chapterCount: number | null;
  progress: { percent: number; lastChapterId: string | null } | null;
}

const SOURCE_LABELS: Record<string, string> = {
  purchased: "Purchased",
  subscription: "Subscription",
  free: "Free",
  granted: "Granted",
};

const SOURCE_VARIANTS: Record<string, "success" | "secondary" | "outline" | "default"> = {
  purchased: "success",
  subscription: "secondary",
  free: "outline",
  granted: "default",
};

export default function LibraryPage() {
  const t = useTranslations("library");
  const tCommon = useTranslations("common");
  const locale = useLocale();

  const [search, setSearch] = useState("");
  const [type, setType] = useState<"ALL" | "ARTICLE" | "BOOK">("ALL");
  const [page, setPage] = useState(1);
  const debounced = useDebounce(search, 300);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["library", page, type, debounced],
    queryFn: () =>
      api.getPage<LibraryItem>("/library", {
        query: {
          page,
          pageSize: 12,
          type: type === "ALL" ? undefined : type,
          q: debounced || undefined,
        },
      }),
  });

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <PageHeader title={t("title")} description={t("subtitle")} />

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[220px] flex-1">
          <Search
            className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setPage(1);
            }}
            placeholder={t("search")}
            className="ps-9"
          />
        </div>
        {(
          [
            { key: "ALL", label: t("all") },
            { key: "ARTICLE", label: tCommon("articles") },
            { key: "BOOK", label: tCommon("books") },
          ] as const
        ).map((option) => (
          <Button
            key={option.key}
            variant={type === option.key ? "default" : "outline"}
            size="sm"
            onClick={() => {
              setType(option.key);
              setPage(1);
            }}
          >
            {option.label}
          </Button>
        ))}
      </div>

      {isLoading ? (
        <LoadingState />
      ) : isError ? (
        <ErrorState onRetry={() => void refetch()} />
      ) : (data?.items.length ?? 0) === 0 ? (
        <EmptyState
          icon={LibraryIcon}
          title={t("empty")}
          description={t("emptyDesc")}
          action={
            <Link href="/explore">
              <Button>{tCommon("viewAll")}</Button>
            </Link>
          }
        />
      ) : (
        <>
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {data!.items.map((item) => {
              const Icon = item.type === "BOOK" ? BookOpen : FileText;
              const href =
                item.type === "BOOK"
                  ? item.progress?.lastChapterId
                    ? `/books/${item.slug}#${item.progress.lastChapterId}`
                    : `/books/${item.slug}`
                  : `/articles/${item.slug}`;

              return (
                <Card
                  key={item.id}
                  className="ink-card ink-card-hover grain h-full overflow-hidden"
                >
                  {item.coverImageUrl ? (
                    <div
                      className="h-40 w-full bg-cover bg-center"
                      style={{ backgroundImage: `url(${item.coverImageUrl})` }}
                    />
                  ) : (
                    <div className="aurora flex h-40 w-full items-center justify-center">
                      <Icon className="ink-text h-10 w-10" aria-hidden="true" />
                    </div>
                  )}
                  <CardContent className="space-y-3 p-4">
                    <div className="flex items-start justify-between gap-2">
                      <Badge variant={SOURCE_VARIANTS[item.source]} className="text-[10px]">
                        {SOURCE_LABELS[item.source]}
                      </Badge>
                      <Badge variant="outline" className="gap-1 text-[10px]">
                        <Icon className="h-3 w-3" aria-hidden="true" />
                        {item.type}
                      </Badge>
                    </div>

                    <h3 className="line-clamp-2 text-base font-semibold leading-snug">
                      {item.title}
                    </h3>

                    <div className="flex items-center gap-2">
                      <Avatar
                        src={item.authorAvatar}
                        name={item.authorName ?? item.authorUsername}
                        size="sm"
                        className="h-6 w-6"
                      />
                      <span className="truncate text-xs text-muted-foreground">
                        {item.authorName ?? item.authorUsername}
                      </span>
                    </div>

                    {item.progress && item.progress.percent > 0 && (
                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="text-muted-foreground">{item.progress.percent}%</span>
                          {item.chapterCount && (
                            <span className="text-muted-foreground">
                              {item.progress.percent === 100
                                ? t("completed")
                                : t("continueReading")}
                            </span>
                          )}
                        </div>
                        <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                          <div
                            className={cn(
                              "h-full rounded-full transition-all",
                              item.progress.percent === 100
                                ? "bg-[hsl(var(--teal))]"
                                : "bg-[hsl(var(--amber))]",
                            )}
                            style={{ width: `${item.progress.percent}%` }}
                          />
                        </div>
                      </div>
                    )}

                    {item.orderNumber && (
                      <p className="font-mono text-[10px] text-muted-foreground">
                        {item.orderNumber}
                      </p>
                    )}
                    {item.planName && (
                      <p className="text-[10px] text-muted-foreground">
                        {t("viaPlan", { plan: item.planName })}
                      </p>
                    )}

                    <p className="text-[11px] text-muted-foreground">
                      {t("added")} {formatDate(item.grantedAt, locale)}
                    </p>

                    <div className="space-y-2">
                      <Link href={href} className="block">
                        <Button size="sm" variant="outline" className="w-full gap-1.5">
                          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                          {item.progress && item.progress.percent > 0
                            ? t("continueReading")
                            : t("startReading")}
                        </Button>
                      </Link>

                      {item.downloadable && (
                        <LibraryDownloadButton
                          targetType={item.targetType}
                          targetId={item.targetId}
                          formats={item.downloadFormats}
                          className="w-full"
                        />
                      )}
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>

          {data!.meta.totalPages > 1 && (
            <div className="flex justify-center pt-4">
              <div className="flex gap-1">
                {Array.from({ length: data!.meta.totalPages }, (_, i) => i + 1).map((p) => (
                  <Button
                    key={p}
                    variant={p === page ? "default" : "outline"}
                    size="sm"
                    onClick={() => setPage(p)}
                  >
                    {p}
                  </Button>
                ))}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
