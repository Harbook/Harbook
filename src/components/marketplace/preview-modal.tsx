"use client";

import { useLocale, useTranslations } from "next-intl";
import { BookOpen, FileText, ShoppingBag } from "lucide-react";
import { Link } from "@/i18n/navigation";
// import {
//   Avatar,
//   Badge,
//   Dialog,
//   DialogContent,
//   DialogDescription,
//   DialogHeader,
//   DialogTitle,
// } from "@/components/ui";
import { PriceTag } from "./price-tag";
import { formatCompact } from "@/lib/format";
import type { MarketItem } from "./item-card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "../ui/dialog";
import { Badge } from "../ui/badge";
import { Avatar } from "../ui/avatar";

export interface PreviewModalProps {
  item: MarketItem | null;
  open: boolean;
  onOpenChange(open: boolean): void;
}

export function PreviewModal({ item, open, onOpenChange }: PreviewModalProps) {
  const t = useTranslations("marketplace");
  const tCommon = useTranslations("common");
  const locale = useLocale();

  if (!item) return null;

  const contentHref =
    item.type === "BOOK" ? `/books/${item.targetSlug}` : `/articles/${item.targetSlug}`;
  const Icon = item.type === "BOOK" ? BookOpen : FileText;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <div className="flex items-center gap-2">
            <Badge variant="secondary" className="gap-1 text-[10px]">
              <Icon className="h-3 w-3" aria-hidden="true" />
              {item.type}
            </Badge>
            <span className="text-[11px] tabular-nums text-muted-foreground">
              {formatCompact(item.salesCount, locale)} {t("sales")}
            </span>
          </div>
          <DialogTitle className="text-start text-xl">{item.title}</DialogTitle>
          {item.description && (
            <DialogDescription className="text-start leading-7">
              {item.description}
            </DialogDescription>
          )}
        </DialogHeader>

        {item.coverImageUrl && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={item.coverImageUrl}
            alt=""
            className="h-44 w-full rounded-lg border object-cover"
          />
        )}

        <div className="flex items-center justify-between gap-3 rounded-lg border bg-muted/40 p-4">
          <Link
            href={`/authors/${item.seller.username}`}
            className="flex min-w-0 items-center gap-2"
          >
            <Avatar
              src={item.seller.avatarUrl}
              name={item.seller.name ?? item.seller.username}
              size="sm"
            />
            <div className="min-w-0">
              <p className="truncate text-sm font-medium">
                {item.seller.name ?? item.seller.username}
              </p>
              <p className="truncate text-xs text-muted-foreground">@{item.seller.username}</p>
            </div>
          </Link>
          <PriceTag
            access="PAID"
            priceCents={item.priceCents}
            currencyCode={item.currencyCode}
            compareAtPriceCents={item.compareAtPriceCents}
            size="lg"
          />
        </div>

        <div className="flex flex-col gap-2 sm:flex-row">
          <Link
            href={contentHref}
            className="inline-flex h-11 flex-1 items-center justify-center rounded-lg border px-4 text-sm font-medium hover:bg-accent"
          >
            {tCommon("preview")}
          </Link>
          <Link
            href={`/checkout?targetType=${item.type}&targetId=${item.targetId}`}
            className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground"
          >
            <ShoppingBag className="h-4 w-4" aria-hidden="true" />
            {t("buyNow")}
          </Link>
        </div>

        <p className="text-center text-[11px] text-muted-foreground">{t("secureCheckout")}</p>
      </DialogContent>
    </Dialog>
  );
}
