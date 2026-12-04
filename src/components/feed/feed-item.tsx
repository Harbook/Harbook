"use client";

import { useLocale, useTranslations } from "next-intl";
import { Heart, MessageSquare, Share2 } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { formatCompact, formatRelativeTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { FeedItem as FeedItemType } from "@/types/feed.types";

export interface FeedItemProps {
  item: FeedItemType;
  onLike?(id: string): void;
  onShare?(id: string): void;
  onComment?(id: string): void;
}

export function FeedItem({ item, onLike, onShare, onComment }: FeedItemProps) {
//   const t = useTranslations("social");
  const tCommon = useTranslations("common");
  const locale = useLocale();

  const contentHref = item.article
    ? `/articles/${item.article.slug}`
    : item.book
      ? `/books/${item.book.slug}`
      : null;

  return (
    <article className="ink-card space-y-3 p-5">
      {/* Header */}
      <div className="flex items-start gap-3">
        <Link href={`/authors/${item.author.username}`}>
          <Avatar
            src={item.author.avatarUrl}
            name={item.author.name ?? item.author.username}
            size="md"
          />
        </Link>
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <Link
              href={`/authors/${item.author.username}`}
              className="truncate font-semibold hover:text-primary"
            >
              {item.author.name ?? item.author.username}
            </Link>
            <span className="shrink-0 text-xs text-muted-foreground">
              {formatRelativeTime(item.publishedAt, locale)}
            </span>
          </div>
          <p className="text-xs text-muted-foreground">@{item.author.username}</p>
        </div>
        {item.visibility !== "PUBLIC" && (
          <Badge variant="secondary" className="shrink-0 text-[10px]">
            {item.visibility}
          </Badge>
        )}
      </div>

      {/* Body */}
      <div className="ps-12">
        <p className="whitespace-pre-wrap text-sm leading-7">{item.body}</p>

        {/* Attached content preview */}
        {contentHref && (item.article || item.book) && (
          <Link href={contentHref} className="mt-3 block">
            <div className="rounded-lg border bg-muted/40 p-3 transition-colors hover:bg-muted">
              <p className="text-xs uppercase tracking-wider text-muted-foreground">
                {item.article ? tCommon("articles") : tCommon("books")}
              </p>
              <p className="mt-1 font-medium">
                {item.article?.title ?? item.book?.title}
              </p>
            </div>
          </Link>
        )}
      </div>

      {/* Actions */}
      <div className="flex items-center gap-4 border-t pt-3 ps-12 text-sm">
        <button
          type="button"
          onClick={() => onLike?.(item.id)}
          disabled={!onLike}
          className={cn(
            "inline-flex items-center gap-1.5 transition-colors",
            item.viewerLiked ? "text-[hsl(var(--vermillion))]" : "text-muted-foreground hover:text-foreground",
            !onLike && "cursor-not-allowed opacity-50",
          )}
        >
          <Heart
            className={cn("h-4 w-4", item.viewerLiked && "fill-current")}
            aria-hidden="true"
          />
          <span className="tabular-nums">{formatCompact(item.likeCount, locale)}</span>
        </button>

        <button
          type="button"
          onClick={() => onComment?.(item.id)}
          disabled={!onComment}
          className="inline-flex items-center gap-1.5 text-muted-foreground transition-colors hover:text-foreground disabled:cursor-not-allowed disabled:opacity-50"
        >
          <MessageSquare className="h-4 w-4" aria-hidden="true" />
          <span className="tabular-nums">{formatCompact(item.commentCount, locale)}</span>
        </button>

        <button
          type="button"
          onClick={() => onShare?.(item.id)}
          disabled={!onShare}
          className="inline-flex items-center gap-1.5 text-muted-foreground transition-colors hover:text-foreground disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Share2 className="h-4 w-4" aria-hidden="true" />
          <span className="tabular-nums">{formatCompact(item.shareCount, locale)}</span>
        </button>
      </div>
    </article>
  );
}