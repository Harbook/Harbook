"use client";

import { useTranslations } from "next-intl";
import { Store } from "lucide-react";
import { EmptyState } from "@/components/shared/empty-state";
import { ItemCard, type MarketItem } from "./item-card";
import { cn } from "@/lib/utils";
import { Skeleton } from "../ui/skeleton";

export interface ItemGridProps {
  items: MarketItem[];
  loading?: boolean;
  onPreview?(item: MarketItem): void;
  onToggleStatus?(item: MarketItem): void;
  togglingId?: string | null;
  className?: string;
}

export function ItemGrid({
  items,
  loading = false,
  onPreview,
  onToggleStatus,
  togglingId,
  className,
}: ItemGridProps) {
  const t = useTranslations("marketplace");

  if (loading) {
    return (
      <div className={cn("grid gap-5 sm:grid-cols-2 xl:grid-cols-3", className)}>
        {Array.from({ length: 6 }).map((_, index) => (
          <div key={index} className="ink-card space-y-3 p-5">
            <Skeleton className="h-40 w-full rounded-lg" />
            <Skeleton className="h-5 w-3/4" />
            <Skeleton className="h-4 w-1/2" />
            <Skeleton className="h-9 w-full" />
          </div>
        ))}
      </div>
    );
  }

  if (items.length === 0) {
    return <EmptyState icon={Store} title={t("emptyStore")} description={t("emptyStoreDesc")} />;
  }

  return (
    <div className={cn("grid gap-5 sm:grid-cols-2 xl:grid-cols-3", className)}>
      {items.map((item) => (
        <ItemCard
          key={item.id}
          item={item}
          onPreview={onPreview}
          onToggleStatus={onToggleStatus}
          isTogglingStatus={togglingId === item.id}
        />
      ))}
    </div>
  );
}
