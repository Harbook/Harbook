"use client";

import { useMemo } from "react";
import { useParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocale, useTranslations } from "next-intl";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  ChevronLeft,
  ExternalLink,
  Layers,
  Lock,
} from "lucide-react";
import { Link } from "@/i18n/navigation";
import { api, ApiClientError } from "@/lib/api-client";
import { ErrorState } from "@/components/shared/error-state";
import { useToast } from "@/hooks/use-toast";
import { formatCompact, formatDate } from "@/lib/format";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";

/**
 * Mirrors GET /api/v1/chapters/{id}, which returns the readable chapter envelope
 * from getReadableChapter. The chapter meta carries flattened book fields
 * (bookTitle / bookSlug); there is no nested `book` object and no
 * previousChapterId / nextChapterId in the payload.
 */
interface ChapterMeta {
  id: string;
  bookId: string;
  bookSlug: string;
  bookTitle: string;
  slug: string;
  title: string;
  orderIndex: number;
  status: string;
  isFreePreview: boolean;
  wordCount: number;
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

interface ChapterResponse {
  chapter: ChapterMeta;
  content: unknown;
  contentText: string;
  locked: boolean;
  accessReason: string;
}

interface ChapterSibling {
  id: string;
  title: string;
  orderIndex: number;
  status: string;
}

export default function ChapterDetailPage() {
  const { id } = useParams<{ id: string }>();
  const t = useTranslations("dashboard.chapters.detail");
  const tChapters = useTranslations("chapters");
  const tCommon = useTranslations("common");
  const tErrors = useTranslations("errors");
  const locale = useLocale();
  const toast = useToast();
  const queryClient = useQueryClient();

  const detail = useQuery({
    queryKey: ["dashboard", "chapter", id],
    queryFn: () => api.get<ChapterResponse>(`/chapters/${id}`),
  });

  const chapter = detail.data?.chapter;

  /**
   * Neighbour navigation is derived from the book's ordered chapter list because
   * the API does not return previous/next ids. getAll walks every page so the
   * ordering stays correct for books above MAX_PAGE_SIZE.
   */
  const siblings = useQuery({
    queryKey: ["dashboard", "chapter", id, "siblings", chapter?.bookId],
    queryFn: () => api.getAll<ChapterSibling>("/chapters", { query: { bookId: chapter!.bookId } }),
    enabled: Boolean(chapter?.bookId),
  });

  const ordered = useMemo(
    () => [...(siblings.data ?? [])].sort((a, b) => a.orderIndex - b.orderIndex),
    [siblings.data],
  );

  const position = ordered.findIndex((item) => item.id === id);
  const previous = position > 0 ? ordered[position - 1] : null;
  const next = position >= 0 && position < ordered.length - 1 ? ordered[position + 1] : null;

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ["dashboard", "chapter", id] });
    void queryClient.invalidateQueries({ queryKey: ["chapters"] });
  };

  const onError = (error: unknown) =>
    toast.error(tErrors("generic"), error instanceof ApiClientError ? error.message : undefined);

  const togglePreview = useMutation({
    mutationFn: (value: boolean) => api.patch(`/chapters/${id}`, { isFreePreview: value }),
    onSuccess: invalidate,
    onError,
  });

  const publish = useMutation({
    mutationFn: () => api.post("/publishing/publish", { targetType: "CHAPTER", targetId: id }),
    onSuccess: () => {
      toast.success(tChapters("published"));
      invalidate();
    },
    onError,
  });

  const statusVariant: "success" | "secondary" | "warning" =
    chapter?.status === "PUBLISHED"
      ? "success"
      : chapter?.status === "DRAFT"
        ? "secondary"
        : "warning";

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <Link
        href="/chapters"
        className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ChevronLeft className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
        {t("backToList")}
      </Link>

      {detail.isLoading ? (
        <>
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-48 w-full" />
        </>
      ) : detail.isError || !chapter ? (
        <ErrorState onRetry={() => void detail.refetch()} />
      ) : (
        <>
          <Card className="ink-card grain">
            <CardContent className="space-y-4 p-6">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="outline" className="gap-1">
                      <BookOpen className="h-3 w-3" aria-hidden="true" />
                      {t("chapter")} {position >= 0 ? position + 1 : chapter.orderIndex + 1}
                      {ordered.length > 0 && ` / ${ordered.length}`}
                    </Badge>
                    <Badge variant={statusVariant}>{chapter.status}</Badge>
                    {chapter.isFreePreview && <Badge variant="secondary">{t("freePreview")}</Badge>}
                  </div>

                  <h1 className="mt-2 text-balance text-2xl font-bold tracking-tight">
                    {chapter.title}
                  </h1>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {formatDate(chapter.updatedAt, locale)} ·{" "}
                    {formatCompact(chapter.wordCount ?? 0, locale)} {t("words")}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {chapter.status !== "PUBLISHED" && (
                    <Button size="sm" onClick={() => publish.mutate()} loading={publish.isPending}>
                      {tCommon("publish")}
                    </Button>
                  )}
                  <Button asChild size="sm" variant="outline">
                    <Link href={`/books/${chapter.bookSlug}`}>
                      <ExternalLink className="me-1.5 h-3.5 w-3.5" aria-hidden="true" />
                      {t("viewBook")}
                    </Link>
                  </Button>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4 text-sm">
                <Link
                  href={`/dashboard/books/${chapter.bookId}`}
                  className="inline-flex min-w-0 items-center gap-2 font-medium text-primary hover:underline"
                >
                  <Layers className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span className="truncate">{chapter.bookTitle}</span>
                </Link>
                <Link
                  href="/chapters"
                  className="shrink-0 text-xs font-medium text-muted-foreground hover:text-foreground"
                >
                  {t("manageChapters")}
                </Link>
              </div>

              <div className="border-t pt-4">
                <Switch
                  label={t("freePreview")}
                  checked={chapter.isFreePreview}
                  onCheckedChange={(value) => togglePreview.mutate(value)}
                  disabled={togglePreview.isPending}
                />
              </div>

              <div className="flex items-center justify-between gap-2 border-t pt-4">
                {previous ? (
                  <Button asChild size="sm" variant="outline">
                    <Link href={`/dashboard/chapters/${previous.id}`}>
                      <ArrowLeft className="me-1.5 h-3.5 w-3.5 rtl:rotate-180" aria-hidden="true" />
                      {t("previous")}
                    </Link>
                  </Button>
                ) : (
                  <span />
                )}
                {next ? (
                  <Button asChild size="sm" variant="outline">
                    <Link href={`/dashboard/chapters/${next.id}`}>
                      {t("next")}
                      <ArrowRight
                        className="ms-1.5 h-3.5 w-3.5 rtl:rotate-180"
                        aria-hidden="true"
                      />
                    </Link>
                  </Button>
                ) : (
                  <span />
                )}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="space-y-3 p-6">
              <h2 className="text-sm font-semibold">{t("contentTitle")}</h2>

              {detail.data?.locked ? (
                <div className="flex items-start gap-2 rounded-lg border bg-muted/40 p-4 text-sm text-muted-foreground">
                  <Lock className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{t("locked")}</span>
                </div>
              ) : detail.data?.contentText ? (
                <div className="max-h-[60vh] overflow-y-auto whitespace-pre-wrap text-sm leading-7">
                  {detail.data.contentText}
                </div>
              ) : (
                <p className="py-6 text-center text-sm text-muted-foreground">
                  {tChapters("empty")}
                </p>
              )}
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
