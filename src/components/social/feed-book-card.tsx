"use client";

import { useLocale, useTranslations } from "next-intl";
import { BookOpen, Heart, Layers } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { Avatar } from "@/components/ui/avatar";
import { Card, CardContent } from "@/components/ui/card";
import { formatDate } from "@/lib/format";

export interface FeedBookCard {
  id: string;
  slug: string;
  title: string;
  description: string | null;
  coverImageUrl: string | null;
  authorUsername: string;
  authorName: string | null;
  authorAvatarUrl: string | null;
  chapterCount: number;
  likeCount: number;
  publishedAt: string;
}

export interface FeedBookCardProps {
  book: FeedBookCard;
  /** Compact variant for sidebar usage. */
  compact?: boolean;
}

/**
 * Book recommendation card displayed in the social feed timeline
 * or sidebar. Shows cover, title, author and basic engagement stats.
 *
 * CHANGE (seo): same alt policy as FeedArticleCard — compact thumbnails are
 * redundant inside their own titled link (alt=""), while the standalone cover
 * link in the full card is named after the book so book covers become
 * discoverable in image search.
 * Also merged the two separate next-intl imports into one.
 */
export function FeedBookCard({ book, compact = false }: FeedBookCardProps) {
  const t = useTranslations("common");
  const locale = useLocale();
  const authorName = book.authorName ?? book.authorUsername;
  const href = `/books/${book.slug}`;

  if (compact) {
    return (
      <Link href={href} className="block rounded-lg p-2 transition-colors hover:bg-accent">
        <div className="flex gap-3">
          {book.coverImageUrl ? (
            <div className="shrink-0 overflow-hidden rounded-md">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={book.coverImageUrl}
                alt=""
                className="h-14 w-10 object-cover"
              />
            </div>
          ) : null}
          <div className="min-w-0 flex-1">
            <p className="line-clamp-2 text-xs font-semibold">{book.title}</p>
            <p className="mt-0.5 truncate text-[10px] text-muted-foreground">
              {authorName}
            </p>
          </div>
        </div>
      </Link>
    );
  }

  return (
    <Card className="ink-card grain overflow-hidden border-[hsl(var(--amber)/0.3)]">
      <div className="h-1 bg-gradient-to-r from-[hsl(var(--amber))] to-[hsl(var(--teal))]" />
      <CardContent className="space-y-3 p-5">
        <div className="flex items-center gap-2">
          <BookOpen className="h-3.5 w-3.5 text-[hsl(var(--amber))]" aria-hidden="true" />
          <span className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">
            {t("book")}
          </span>
        </div>

        <div className="flex gap-4">
          {book.coverImageUrl ? (
            <Link href={href} className="shrink-0" tabIndex={-1} aria-label={book.title}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={book.coverImageUrl}
                alt={book.title}
                className="h-24 w-16 rounded-md object-cover shadow-md"
              />
            </Link>
          ) : null}
          <div className="min-w-0 flex-1 space-y-1">
            <Link href={href}>
              <h3 className="line-clamp-2 text-sm font-semibold leading-snug hover:text-primary">
                {book.title}
              </h3>
            </Link>
            {book.description ? (
              <p className="line-clamp-2 text-xs leading-5 text-muted-foreground">
                {book.description}
              </p>
            ) : null}
          </div>
        </div>

        <div className="flex items-center justify-between border-t pt-3">
          <Link
            href={`/authors/${book.authorUsername}`}
            className="flex items-center gap-2"
          >
            <Avatar
              src={book.authorAvatarUrl}
              name={authorName}
              size="xs"
            />
            <span className="truncate text-[11px] text-muted-foreground">
              {authorName}
            </span>
          </Link>
          <div className="flex items-center gap-3 text-[10px] text-muted-foreground">
            <span className="inline-flex items-center gap-1 tabular-nums">
              <Layers className="h-3 w-3" aria-hidden="true" />
              {book.chapterCount}
            </span>
            <span className="inline-flex items-center gap-1 tabular-nums">
              <Heart className="h-3 w-3" aria-hidden="true" />
              {book.likeCount}
            </span>
            <span>{formatDate(book.publishedAt, locale)}</span>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}