"use client";

import { useParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { useLocale, useTranslations } from "next-intl";
import { ArrowLeft, ArrowRight, BookOpen, ChevronLeft, Edit, FileText } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { api } from "@/lib/api-client";
// import { Badge, Button, Card, CardContent, Skeleton } from "@/components/ui";
import { ErrorState } from "@/components/shared/error-state";
import { formatCompact, formatDate } from "@/lib/format";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

interface ChapterDetail {
  id: string;
  bookId: string;
  orderIndex: number;
  title: string;
  slug: string;
  status: string;
  isFreePreview: boolean;
  wordCount: number;
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
  book: {
    id: string;
    title: string;
    slug: string;
    authorId: string;
  };
  previousChapterId: string | null;
  nextChapterId: string | null;
}

export default function ChapterDetailPage() {
  const { id } = useParams<{ id: string }>();
  const t = useTranslations("dashboard.chapters.detail");
  const tCommon = useTranslations("common");
  const locale = useLocale();

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["dashboard", "chapter", id],
    queryFn: () => api.get<{ chapter: ChapterDetail }>(`/chapters/${id}`).then((d) => d.chapter),
  });

  const statusVariant =
    data?.status === "PUBLISHED" ? "success" : data?.status === "DRAFT" ? "secondary" : "warning";

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <Link
        href="/chapters"
        className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ChevronLeft className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
        {t("backToList")}
      </Link>

      {isLoading ? (
        <>
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-48 w-full" />
        </>
      ) : isError ? (
        <ErrorState onRetry={() => void refetch()} />
      ) : data ? (
        <>
          <Card className="ink-card grain">
            <CardContent className="space-y-4 p-6">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="outline" className="gap-1">
                      <BookOpen className="h-3 w-3" aria-hidden="true" />
                      {t("chapter")} #{data.orderIndex + 1}
                    </Badge>
                    <Badge variant={statusVariant as "success" | "secondary" | "warning"}>
                      {data.status}
                    </Badge>
                    {data.isFreePreview && (
                      <Badge variant="secondary" className="gap-1">
                        {t("freePreview")}
                      </Badge>
                    )}
                  </div>
                  <h1 className="mt-2 text-balance text-2xl font-bold tracking-tight">
                    {data.title}
                  </h1>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {formatDate(data.updatedAt, locale)} · {formatCompact(data.wordCount, locale)}{" "}
                    {t("words")}
                  </p>
                </div>
                <Link href={`/editor/${data.bookId}`}>
                  <Button size="sm" variant="outline" className="gap-1.5">
                    <Edit className="h-3.5 w-3.5" aria-hidden="true" />
                    {t("editInBook")}
                  </Button>
                </Link>
              </div>

              <div className="flex flex-wrap items-center gap-2 border-t pt-4 text-sm">
                <FileText className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                <Link
                  href={`/dashboard/books/${data.bookId}`}
                  className="font-medium text-primary hover:underline"
                >
                  {data.book.title}
                </Link>
              </div>

              <div className="flex items-center justify-between gap-2 border-t pt-4">
                {data.previousChapterId ? (
                  <Link href={`/dashboard/chapters/${data.previousChapterId}`}>
                    <Button size="sm" variant="outline" className="gap-1.5">
                      <ArrowLeft className="h-3.5 w-3.5 rtl:rotate-180" aria-hidden="true" />
                      {t("previous")}
                    </Button>
                  </Link>
                ) : (
                  <span />
                )}
                {data.nextChapterId ? (
                  <Link href={`/dashboard/chapters/${data.nextChapterId}`}>
                    <Button size="sm" variant="outline" className="gap-1.5">
                      {t("next")}
                      <ArrowRight className="h-3.5 w-3.5 rtl:rotate-180" aria-hidden="true" />
                    </Button>
                  </Link>
                ) : (
                  <span />
                )}
              </div>
            </CardContent>
          </Card>
        </>
      ) : null}
    </div>
  );
}
