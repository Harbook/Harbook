"use client";

import { useLocale, useTranslations } from "next-intl";
import { BookOpen, FileText, Pause, Play, ShoppingBag } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { PriceTag } from "./price-tag";
import { formatCompact } from "@/lib/format";
import { cn, truncate } from "@/lib/utils";
import { Card, CardContent } from "../ui/card";
import { Badge } from "../ui/badge";
import { Avatar } from "../ui/avatar";

export interface MarketItem {
  id: string;
  slug: string;
  type: "ARTICLE" | "BOOK";
  targetId: string;
  targetSlug: string;
  title: string;
  description: string | null;
  coverImageUrl: string | null;
  priceCents: number;
  currencyCode: string;
  compareAtPriceCents: number | null;
  status: string;
  salesCount: number;
  seller: { id: string; username: string; name: string | null; avatarUrl: string | null };
}

export interface ItemCardProps {
  item: MarketItem;
  onPreview?(item: MarketItem): void;
  onToggleStatus?(item: MarketItem): void;
  isTogglingStatus?: boolean;
  className?: string;
}

export function ItemCard({
  item,
  onPreview,
  onToggleStatus,
  isTogglingStatus = false,
  className,
}: ItemCardProps) {
  const t = useTranslations("marketplace");
  const tCommon = useTranslations("common");
  const locale = useLocale();

  const contentHref =
    item.type === "BOOK" ? `/books/${item.targetSlug}` : `/articles/${item.targetSlug}`;
  const Icon = item.type === "BOOK" ? BookOpen : FileText;
  const isActive = item.status === "ACTIVE";

  return (
    <Card className={cn("ink-card ink-card-hover grain group flex h-full flex-col", className)}>
      <Link
        href={contentHref}
        className="relative block h-40 overflow-hidden bg-secondary"
        tabIndex={-1}
        aria-hidden="true"
      >
        {item.coverImageUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={item.coverImageUrl}
            alt=""
            loading="lazy"
            className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-[1.06]"
          />
        ) : (
          <div className="aurora flex h-full w-full items-center justify-center">
            <Icon className="ink-text h-9 w-9" aria-hidden="true" />
          </div>
        )}
        <span className="absolute start-3 top-3">
          <Badge variant="secondary" className="gap-1 text-[10px]">
            <Icon className="h-3 w-3" aria-hidden="true" />
            {item.type}
          </Badge>
        </span>
        {item.status !== "ACTIVE" && (
          <span className="absolute end-3 top-3">
            <Badge variant="warning" className="text-[10px]">
              {item.status}
            </Badge>
          </span>
        )}
      </Link>

      <CardContent className="flex flex-1 flex-col gap-3 p-5">
        <h3 className="line-clamp-2 text-base font-semibold leading-snug tracking-tight">
          <Link href={contentHref} className="transition-colors hover:text-primary">
            {item.title}
          </Link>
        </h3>

        {item.description && (
          <p className="line-clamp-2 text-xs leading-6 text-muted-foreground">
            {truncate(item.description, 120)}
          </p>
        )}

        <Link href={`/authors/${item.seller.username}`} className="flex items-center gap-2">
          <Avatar
            src={item.seller.avatarUrl}
            name={item.seller.name ?? item.seller.username}
            size="sm"
            className="h-6 w-6"
          />
          <span className="truncate text-xs text-muted-foreground">
            {item.seller.name ?? item.seller.username}
          </span>
        </Link>

        <div className="mt-auto space-y-3 border-t pt-3">
          <div className="flex items-center justify-between gap-2">
            <PriceTag
              access="PAID"
              priceCents={item.priceCents}
              currencyCode={item.currencyCode}
              compareAtPriceCents={item.compareAtPriceCents}
            />
            <span className="text-[11px] tabular-nums text-muted-foreground">
              {formatCompact(item.salesCount, locale)} {t("sales")}
            </span>
          </div>

          <div className="flex gap-2">
            {onPreview && (
              <button
                type="button"
                onClick={() => onPreview(item)}
                className="flex-1 rounded-md border px-3 py-2 text-xs font-medium transition-colors hover:bg-accent"
              >
                {tCommon("preview")}
              </button>
            )}
            {onToggleStatus && (
              <button
                type="button"
                onClick={() => onToggleStatus(item)}
                disabled={isTogglingStatus}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-md border px-3 py-2 text-xs font-medium transition-colors hover:bg-accent disabled:cursor-not-allowed disabled:opacity-50"
              >
                {isActive ? (
                  <>
                    <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                    {t("pauseListing")}
                  </>
                ) : (
                  <>
                    <Play className="h-3.5 w-3.5" aria-hidden="true" />
                    {t("resumeListing")}
                  </>
                )}
              </button>
            )}
            <Link
              href={`/checkout?targetType=${item.type}&targetId=${item.targetId}`}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-md bg-primary px-3 py-2 text-xs font-semibold text-primary-foreground transition-opacity hover:opacity-90"
            >
              <ShoppingBag className="h-3.5 w-3.5" aria-hidden="true" />
              {t("buyNow")}
            </Link>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
