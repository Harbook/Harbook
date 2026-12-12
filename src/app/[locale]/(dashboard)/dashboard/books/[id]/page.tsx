"use client";

import { useParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { useLocale, useTranslations } from "next-intl";
import { BookOpen, ChevronLeft, Edit, ExternalLink, Layers } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { api } from "@/lib/api-client";
import { ErrorState } from "@/components/shared/error-state";
import { PublicationStats, RatingBadge } from "@/components/dashboard/publication-stats";
import { formatCompact, formatDate } from "@/lib/format";
import { Skeleton } from "@/components/ui/skeleton";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

interface BookStats {
  id: string;
  title: string;
  slug: string;
  coverImageUrl: string | null;
  status: string;
  access: string;
  priceCents: number;
  currencyCode: string;
  wordCount: number;
  pageCount: number | null;
  viewCount: number;
  likeCount: number;
  commentCount: number;
  ratingAvg: number;
  ratingCount: number;
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
  chapterCount: number;
  publishedChapterCount: number;
  ordersCount: number;
  revenueCents: number;
  subscribersGranted: number;
  category: { id: string; slug: string; name: string } | null;
  tags: Array<{ id: string; slug: string; name: string }>;
}

export default function BookDetailPage() {
  const { id } = useParams<{ id: string }>();
  const t = useTranslations("dashboard.books.detail");
  const tCommon = useTranslations("common");
  const locale = useLocale();

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["dashboard", "book", id],
    queryFn: () => api.get<{ stats: BookStats }>(`/books/${id}/stats`).then((d) => d.stats),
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

  const chapterProgress =
    data && data.chapterCount > 0
      ? Math.round((data.publishedChapterCount / data.chapterCount) * 100)
      : 0;

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <Link
        href="/dashboard/books"
        className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ChevronLeft className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
        {t("backToList")}
      </Link>

      {isLoading ? (
        <>
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-48 w-full" />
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
            <div className="relative h-40 w-full">
              {data.coverImageUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={data.coverImageUrl}
                  alt=""
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="aurora flex h-full w-full items-center justify-center">
                  <BookOpen className="h-12 w-12 ink-text" aria-hidden="true" />
                </div>
              )}
              <div className="absolute inset-0 bg-gradient-to-t from-[hsl(var(--scrim)/0.8)] to-transparent" />
              <div className="absolute inset-x-0 bottom-0 p-6 text-white">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="outline" className="gap-1 bg-black/40 backdrop-blur">
                    <BookOpen className="h-3 w-3" aria-hidden="true" />
                    {tCommon("books")}
                  </Badge>
                  <Badge variant={statusVariant as "success" | "secondary" | "destructive" | "warning"}>
                    {data.status}
                  </Badge>
                  <Badge variant="secondary">{accessLabel}</Badge>
                </div>
                <h1 className="mt-2 text-balance text-2xl font-bold tracking-tight sm:text-3xl">
                  {data.title}
                </h1>
              </div>
            </div>
            <CardContent className="space-y-4 p-6">
              <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                <span className="inline-flex items-center gap-1">
                  <Layers className="h-3.5 w-3.5" aria-hidden="true" />
                  {data.publishedChapterCount} / {data.chapterCount} {t("chapters")}
                </span>
                <span className="tabular-nums">
                  {formatCompact(data.wordCount, locale)} {t("words")}
                </span>
                <span className="tabular-nums">
                  {t("publishedOn")} {formatDate(data.publishedAt ?? data.createdAt, locale)}
                </span>
                <RatingBadge avg={data.ratingAvg} count={data.ratingCount} />
              </div>

              {data.chapterCount > 0 && (
                <div className="space-y-1.5">
                  <div className="h-2 overflow-hidden rounded-full bg-muted">
                    <div
                      className="h-full rounded-full bg-[hsl(var(--teal))] transition-all"
                      style={{ width: `${chapterProgress}%` }}
                    />
                  </div>
                  <p className="text-[11px] text-muted-foreground tabular-nums">
                    {chapterProgress}% {t("chapterProgress")}
                  </p>
                </div>
              )}

              <div className="flex flex-wrap gap-2">
                {/*
                 * CHANGE (published-editing): route to the dedicated published
                 * editor so the backend knows the intent is "edit the LIVE
                 * book", hydrating the draft from the published chapters.
                 */}
                <Link href={`/editor/published/${data.id}`}>
                  <Button size="sm" variant="outline" className="gap-1.5">
                    <Edit className="h-3.5 w-3.5" aria-hidden="true" />
                    {t("editBook")}
                  </Button>
                </Link>
                <Link href="/chapters">
                  <Button size="sm" variant="outline" className="gap-1.5">
                    <Layers className="h-3.5 w-3.5" aria-hidden="true" />
                    {t("manageChapters")}
                  </Button>
                </Link>
                <Link href={`/books/${data.slug}`}>
                  <Button size="sm" className="gap-1.5">
                    <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                    {t("viewLive")}
                  </Button>
                </Link>
              </div>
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
              ratingAvg: data.ratingAvg,
              ratingCount: data.ratingCount,
            }}
          />
        </>
      ) : null}
    </div>
  );
}