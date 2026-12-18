"use client";

import { useLocale, useTranslations } from "next-intl";
import { Calendar, Eye, FileText, Heart, MessageSquare } from "lucide-react";
import { Link } from "@/i18n/navigation";
// import { Avatar, Badge, Card, CardContent } from "@/components/ui";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { formatCompact, formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";

export interface ArticleCardAdminProps {
  id: string;
  title: string;
  slug: string;
  status: string;
  access: string;
  priceCents: number;
  currencyCode: string;
  wordCount: number;
  viewCount: number;
  likeCount: number;
  commentCount: number;
  publishedAt: string | null;
  updatedAt: string;
  category: { name: string } | null;
}

export function ArticleCardAdmin({ article }: { article: ArticleCardAdminProps }) {
  const t = useTranslations("dashboard.articles");
  const tCommon = useTranslations("common");
  const locale = useLocale();

  const statusVariant =
    article.status === "PUBLISHED"
      ? "success"
      : article.status === "DRAFT"
        ? "secondary"
        : article.status === "ARCHIVED"
          ? "destructive"
          : "warning";

  const accessLabel =
    article.access === "FREE"
      ? tCommon("free")
      : article.access === "PAID"
        ? `${(article.priceCents / 100).toFixed(2)} ${article.currencyCode}`
        : tCommon("subscribersOnly");

  return (
    <Link href={`/dashboard/articles/${article.id}`} className="group block">
      <Card className="ink-card ink-card-hover h-full">
        <CardContent className="space-y-3 p-5">
          <div className="flex items-start justify-between gap-2">
            <div className="flex min-w-0 flex-1 items-start gap-2">
              <span className="mt-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[hsl(var(--ink)/0.12)]">
                <FileText className="ink-text h-4 w-4" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <h3 className="line-clamp-2 font-semibold tracking-tight group-hover:text-primary">
                  {article.title}
                </h3>
                {article.category && (
                  <p className="mt-0.5 truncate text-xs text-muted-foreground">
                    {article.category.name}
                  </p>
                )}
              </div>
            </div>
            <Badge
              variant={statusVariant as "success" | "secondary" | "destructive" | "warning"}
              className="shrink-0"
            >
              {article.status}
            </Badge>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1">
              <Calendar className="h-3 w-3" aria-hidden="true" />
              {formatDate(article.publishedAt ?? article.updatedAt, locale)}
            </span>
            <span className="tabular-nums">
              {formatCompact(article.wordCount, locale)} {t("words")}
            </span>
            <Badge variant="outline" className="text-[10px]">
              {accessLabel}
            </Badge>
          </div>

          <div className="flex flex-wrap items-center gap-3 border-t pt-3 text-xs text-muted-foreground">
            <span
              className={cn(
                "inline-flex items-center gap-1 tabular-nums",
                article.viewCount > 0 && "text-foreground",
              )}
            >
              <Eye className="h-3 w-3" aria-hidden="true" />
              {formatCompact(article.viewCount, locale)}
            </span>
            <span
              className={cn(
                "inline-flex items-center gap-1 tabular-nums",
                article.likeCount > 0 && "text-[hsl(var(--vermillion))]",
              )}
            >
              <Heart
                className={cn("h-3 w-3", article.likeCount > 0 && "fill-current")}
                aria-hidden="true"
              />
              {formatCompact(article.likeCount, locale)}
            </span>
            <span
              className={cn(
                "inline-flex items-center gap-1 tabular-nums",
                article.commentCount > 0 && "text-[hsl(var(--teal))]",
              )}
            >
              <MessageSquare className="h-3 w-3" aria-hidden="true" />
              {formatCompact(article.commentCount, locale)}
            </span>
          </div>
        </CardContent>
      </Card>
    </Link>
  );
}
