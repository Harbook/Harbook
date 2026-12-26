"use client";

import { useLocale, useTranslations } from "next-intl";
import { BookOpen, Heart } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { Avatar } from "@/components/ui/avatar";
import { Card, CardContent } from "@/components/ui/card";
import { formatDate } from "@/lib/format";

export interface FeedArticleCard {
  id: string;
  slug: string;
  title: string;
  excerpt: string | null;
  coverImageUrl: string | null;
  authorUsername: string;
  authorName: string | null;
  authorAvatarUrl: string | null;
  wordCount: number;
  likeCount: number;
  publishedAt: string;
}

export interface FeedArticleCardProps {
  article: FeedArticleCard;
  /** Compact variant for sidebar usage. */
  compact?: boolean;
}

/**
 * Article recommendation card displayed in the social feed timeline
 * or sidebar. Shows cover, title, author and basic engagement stats.
 *
 * CHANGE (seo): alt policy per variant.
 *  - compact: the thumbnail sits INSIDE the same link as the title, so it is
 *    redundant for assistive tech and stays alt="" (avoids double announcing).
 *  - full: the cover is its own link with no text of its own, so it now carries
 *    the article title as alt + an aria-label, making it a named, crawlable
 *    image instead of an anonymous one.
 * Also merged the two separate next-intl imports into one.
 */
export function FeedArticleCard({ article, compact = false }: FeedArticleCardProps) {
  const t = useTranslations("common");
  const locale = useLocale();
  const authorName = article.authorName ?? article.authorUsername;
  const href = `/articles/${article.slug}`;

  if (compact) {
    return (
      <Link href={href} className="block rounded-lg p-2 transition-colors hover:bg-accent">
        <div className="flex gap-3">
          {article.coverImageUrl ? (
            <div className="shrink-0 overflow-hidden rounded-md">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={article.coverImageUrl}
                alt=""
                className="h-12 w-16 object-cover"
              />
            </div>
          ) : null}
          <div className="min-w-0 flex-1">
            <p className="line-clamp-2 text-xs font-semibold">{article.title}</p>
            <p className="mt-0.5 truncate text-[10px] text-muted-foreground">
              {authorName}
            </p>
          </div>
        </div>
      </Link>
    );
  }

  return (
    <Card className="ink-card grain overflow-hidden border-[hsl(var(--ink)/0.3)]">
      <div className="h-1 bg-gradient-to-r from-[hsl(var(--ink))] to-[hsl(var(--teal))]" />
      <CardContent className="space-y-3 p-5">
        <div className="flex items-center gap-2">
          <BookOpen className="h-3.5 w-3.5 text-[hsl(var(--ink))]" aria-hidden="true" />
          <span className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">
            {t("article")}
          </span>
        </div>

        <div className="flex gap-4">
          {article.coverImageUrl ? (
            <Link href={href} className="shrink-0" tabIndex={-1} aria-label={article.title}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={article.coverImageUrl}
                alt={article.title}
                className="h-20 w-28 rounded-lg object-cover shadow-md"
              />
            </Link>
          ) : null}
          <div className="min-w-0 flex-1 space-y-1">
            <Link href={href}>
              <h3 className="line-clamp-2 text-sm font-semibold leading-snug hover:text-primary">
                {article.title}
              </h3>
            </Link>
            {article.excerpt ? (
              <p className="line-clamp-2 text-xs leading-5 text-muted-foreground">
                {article.excerpt}
              </p>
            ) : null}
          </div>
        </div>

        <div className="flex items-center justify-between border-t pt-3">
          <Link
            href={`/authors/${article.authorUsername}`}
            className="flex items-center gap-2"
          >
            <Avatar
              src={article.authorAvatarUrl}
              name={authorName}
              size="xs"
            />
            <span className="truncate text-[11px] text-muted-foreground">
              {authorName}
            </span>
          </Link>
          <div className="flex items-center gap-3 text-[10px] text-muted-foreground">
            <span className="inline-flex items-center gap-1 tabular-nums">
              <Heart className="h-3 w-3" aria-hidden="true" />
              {article.likeCount}
            </span>
            <span>{formatDate(article.publishedAt, locale)}</span>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}