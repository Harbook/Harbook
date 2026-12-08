"use client";

import { useTranslations } from "next-intl";
import { Rss } from "lucide-react";
import { FeedItem } from "./feed-item";
import { EmptyState } from "@/components/shared";
import type { FeedItem as FeedItemType } from "@/types/feed.types";

export interface FeedListProps {
  items: FeedItemType[];
  onLike?(id: string): void;
  onShare?(id: string): void;
  onComment?(id: string): void;
  emptyTitle?: string;
  emptyDescription?: string;
}

export function FeedList({
  items,
  onLike,
  onShare,
  onComment,
  emptyTitle,
  emptyDescription,
}: FeedListProps) {
  const t = useTranslations("social");

  if (items.length === 0) {
    return (
      <EmptyState
        icon={Rss}
        title={emptyTitle ?? t("emptyFeed")}
        description={emptyDescription ?? t("emptyFeedDesc")}
      />
    );
  }

  return (
    <div className="space-y-4">
      {items.map((item) => (
        <FeedItem
          key={item.id}
          item={item}
          onLike={onLike}
          onShare={onShare}
          onComment={onComment}
        />
      ))}
    </div>
  );
}
