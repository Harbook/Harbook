"use client";

import { useLocale, useTranslations } from "next-intl";
import { BookOpen, Calendar, Layers } from "lucide-react";
import { Link } from "@/i18n/navigation";
// import { Avatar, Badge, Card, CardContent } from "@/components/ui";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { formatCompact, formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";

export interface BookCardAdminProps {
  id: string;
  title: string;
  slug: string;
  status: string;
  access: string;
  priceCents: number;
  currencyCode: string;
  wordCount: number;
  viewCount: number;
  ratingAvg: number;
  ratingCount: number;
  chapterCount: number;
  publishedChapterCount: number;
  publishedAt: string | null;
  updatedAt: string;
  coverImageUrl: string | null;
}

export function BookCardAdmin({ book }: { book: BookCardAdminProps }) {
  const t = useTranslations("dashboard.books");
  const tCommon = useTranslations("common");
  const locale = useLocale();

  const statusVariant =
    book.status === "PUBLISHED"
      ? "success"
      : book.status === "DRAFT"
        ? "secondary"
        : book.status === "ARCHIVED"
          ? "destructive"
          : "warning";

  const progress =
    book.chapterCount > 0 ? Math.round((book.publishedChapterCount / book.chapterCount) * 100) : 0;

  return (
    <Link href={`/dashboard/books/${book.id}`} className="group block">
      <Card className="ink-card ink-card-hover h-full overflow-hidden">
        {book.coverImageUrl ? (
          <div
            className="h-32 w-full bg-cover bg-center transition-transform duration-500 group-hover:scale-105"
            style={{ backgroundImage: `url(${book.coverImageUrl})` }}
          />
        ) : (
          <div className="aurora flex h-32 w-full items-center justify-center">
            <BookOpen className="ink-text h-8 w-8" aria-hidden="true" />
          </div>
        )}
        <CardContent className="space-y-3 p-5">
          <div className="flex items-start justify-between gap-2">
            <h3 className="line-clamp-2 flex-1 font-semibold tracking-tight group-hover:text-primary">
              {book.title}
            </h3>
            <Badge
              variant={statusVariant as "success" | "secondary" | "destructive" | "warning"}
              className="shrink-0"
            >
              {book.status}
            </Badge>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1">
              <Calendar className="h-3 w-3" aria-hidden="true" />
              {formatDate(book.publishedAt ?? book.updatedAt, locale)}
            </span>
            <span className="inline-flex items-center gap-1 tabular-nums">
              <Layers className="h-3 w-3" aria-hidden="true" />
              {book.publishedChapterCount} / {book.chapterCount} {t("chapters")}
            </span>
          </div>

          <div className="space-y-1">
            <div className="h-1.5 overflow-hidden rounded-full bg-muted">
              <div
                className={cn(
                  "h-full rounded-full transition-all",
                  progress === 100
                    ? "bg-[hsl(var(--teal))]"
                    : progress > 0
                      ? "bg-[hsl(var(--amber))]"
                      : "bg-[hsl(var(--ink)/0.3)]",
                )}
                style={{ width: `${progress}%` }}
              />
            </div>
            <p className="text-[10px] tabular-nums text-muted-foreground">
              {progress}% · {formatCompact(book.wordCount, locale)} {t("words")} ·{" "}
              {formatCompact(book.viewCount, locale)} {tCommon("views")}
            </p>
          </div>
        </CardContent>
      </Card>
    </Link>
  );
}
