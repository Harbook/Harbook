"use client";

import { useParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { ChevronLeft, Edit, ExternalLink, FileText } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { api } from "@/lib/api-client";
import { ErrorState } from "@/components/shared/error-state";
import { PublicationStats } from "@/components/dashboard/publication-stats";
import { formatCompact, formatDate } from "@/lib/format";
import { useLocale } from "next-intl";
import { Skeleton } from "@/components/ui/skeleton";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

interface ArticleStats {
  id: string;
  title: string;
  slug: string;
  status: string;
  access: string;
  priceCents: number;
  currencyCode: string;
  wordCount: number;
  readingMinutes: number;
  viewCount: number;
  likeCount: number;
  commentCount: number;
  bookmarkCount: number;
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
  category: { id: string; slug: string; name: string } | null;
  tags: Array<{ id: string; slug: string; name: string }>;
  ordersCount: number;
  revenueCents: number;
  subscribersGranted: number;
}

export default function ArticleDetailPage() {
  const { id } = useParams<{ id: string }>();
  const t = useTranslations("dashboard.articles.detail");
  const tCommon = useTranslations("common");
  const locale = useLocale();

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["dashboard", "article", id],
    queryFn: () => api.get<{ stats: ArticleStats }>(`/articles/${id}/stats`).then((d) => d.stats),
  });

  const statusVariant =
    data?.status === "PUBLISHED"
      ? "success"
      : data?.status === "DRAFT"
        ? "secondary"
        : data?.status === "ARCHIVED"
          ? "destructive"
          : "warning";

  const accessLabel = data
    ? data.access === "FREE"
      ? tCommon("free")
      : data.access === "PAID"
        ? `${(data.priceCents / 100).toFixed(2)} ${data.currencyCode}`
        : tCommon("subscribersOnly")
    : "";

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <Link
        href="/dashboard/articles"
        className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ChevronLeft className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
        {t("backToList")}
      </Link>

      {isLoading ? (
        <>
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-40 w-full" />
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 6 }).map((_, index) => (
              <Skeleton key={index} className="h-20 w-full" />
            ))}
          </div>
        </>
      ) : isError ? (
        <ErrorState onRetry={() => void refetch()} />
      ) : data ? (
        <>
          <Card className="ink-card grain overflow-hidden">
            <div className="h-1.5 bg-gradient-to-r from-[hsl(var(--ink))] via-[hsl(var(--amber))] to-[hsl(var(--teal))]" />
            <CardContent className="space-y-4 p-6">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1 space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="outline" className="gap-1">
                      <FileText className="h-3 w-3" aria-hidden="true" />
                      {tCommon("articles")}
                    </Badge>
                    <Badge variant={statusVariant as "success" | "secondary" | "destructive" | "warning"}>
                      {data.status}
                    </Badge>
                    <Badge variant="secondary">{accessLabel}</Badge>
                    {data.category && (
                      <Badge variant="outline">{data.category.name}</Badge>
                    )}
                  </div>
                  <h1 className="text-balance text-2xl font-bold tracking-tight sm:text-3xl">
                    {data.title}
                  </h1>
                  <p className="text-xs text-muted-foreground">
                    {formatDate(data.publishedAt ?? data.createdAt, locale)} ·{" "}
                    {formatCompact(data.wordCount, locale)} {t("words")} ·{" "}
                    {data.readingMinutes} {t("minRead")}
                  </p>
                </div>
                <div className="flex shrink-0 gap-2">
                  {/*
                   * CHANGE (published-editing): route to the dedicated
                   * published editor so the draft is hydrated from the live
                   * article body instead of a stale saved copy.
                   */}
                  <Link href={`/editor/published/${data.id}`}>
                    <Button size="sm" variant="outline" className="gap-1.5">
                      <Edit className="h-3.5 w-3.5" aria-hidden="true" />
                      {t("edit")}
                    </Button>
                  </Link>
                  <Link href={`/articles/${data.slug}`}>
                    <Button size="sm" className="gap-1.5">
                      <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                      {t("viewLive")}
                    </Button>
                  </Link>
                </div>
              </div>

              {/* SAFE MAPPING FIX: Added optional chaining to prevent crash */}
              {data?.tags && data.tags.length > 0 && (
                <div className="flex flex-wrap gap-1.5 border-t pt-3">
                  {data.tags.map((tag) => (
                    <Badge key={tag.id} variant="outline" className="text-[10px]">
                      #{tag.name}
                    </Badge>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          <PublicationStats
            stats={{
              viewCount: data.viewCount,
              likeCount: data.likeCount,
              commentCount: data.commentCount,
              ordersCount: data.ordersCount,
              revenueCents: data.revenueCents,
              subscribersGranted: data.subscribersGranted,
              currencyCode: data.currencyCode,
              bookmarkCount: data.bookmarkCount,
            }}
          />

          <Card>
            <CardContent className="space-y-3 p-6">
              <h3 className="text-sm font-semibold">{t("quickStats")}</h3>
              <dl className="grid gap-3 text-sm sm:grid-cols-3">
                <div>
                  <dt className="text-xs text-muted-foreground">{t("totalViews")}</dt>
                  <dd className="text-lg font-bold tabular-nums">
                    {formatCompact(data.viewCount, locale)}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">{t("totalLikes")}</dt>
                  <dd className="text-lg font-bold tabular-nums">
                    {formatCompact(data.likeCount, locale)}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">{t("totalComments")}</dt>
                  <dd className="text-lg font-bold tabular-nums">
                    {formatCompact(data.commentCount, locale)}
                  </dd>
                </div>
              </dl>
            </CardContent>
          </Card>
        </>
      ) : null}
    </div>
  );
}