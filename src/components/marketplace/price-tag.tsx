"use client";

import { useLocale, useTranslations } from "next-intl";
import { Lock } from "lucide-react";
// import { Badge } from "@/components/ui";
import { formatCurrency } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Badge } from "../ui/badge";

export interface PriceTagProps {
  access: "FREE" | "PAID" | "SUBSCRIBERS";
  priceCents: number;
  currencyCode: string;
  compareAtPriceCents?: number | null;
  size?: "sm" | "md" | "lg";
  className?: string;
}

export function PriceTag({
  access,
  priceCents,
  currencyCode,
  compareAtPriceCents,
  size = "md",
  className,
}: PriceTagProps) {
  const t = useTranslations("common");
  const locale = useLocale();

  if (access === "FREE") {
    return (
      <Badge variant="success" className={className}>
        {t("free")}
      </Badge>
    );
  }

  if (access === "SUBSCRIBERS") {
    return (
      <Badge className={cn("gap-1 bg-[hsl(var(--ink))] text-primary-foreground", className)}>
        <Lock className="h-3 w-3" aria-hidden="true" />
        {t("subscribersOnly")}
      </Badge>
    );
  }

  const sizeClass = size === "lg" ? "text-2xl" : size === "sm" ? "text-sm" : "text-lg";
  const hasDiscount = Boolean(compareAtPriceCents && compareAtPriceCents > priceCents);

  return (
    <span className={cn("inline-flex items-baseline gap-2", className)}>
      <span className={cn("ink-text font-bold tabular-nums", sizeClass)}>
        {formatCurrency(priceCents, currencyCode, locale)}
      </span>
      {hasDiscount && (
        <span className="text-xs tabular-nums text-muted-foreground line-through">
          {formatCurrency(compareAtPriceCents!, currencyCode, locale)}
        </span>
      )}
    </span>
  );
}
