"use client";

import { useLocale, useTranslations } from "next-intl";
import { BookOpen, FileText, ShieldCheck, User } from "lucide-react";
import { Card, CardContent, Badge } from "@/components/ui";
// import { Avatar } from "@/components/ui/avatar";
import { formatCurrency } from "@/lib/format";

export interface CheckoutSummaryProps {
  targetType: "ARTICLE" | "BOOK";
  target: {
    title: string;
    slug: string;
    coverImageUrl: string | null;
    authorUsername: string;
  };
  seller: {
    username: string;
    name: string | null;
  };
  amountCents: number;
  platformFeeCents: number;
  currencyCode: string;
}

export function CheckoutSummary({
  targetType,
  target,
  seller,
  amountCents,
  platformFeeCents,
  currencyCode,
}: CheckoutSummaryProps) {
  const t = useTranslations("checkout");
//   const tCommon = useTranslations("common");
  const locale = useLocale();

  const Icon = targetType === "BOOK" ? BookOpen : FileText;
  const sellerNet = amountCents - platformFeeCents;

  return (
    <Card className="ink-card grain">
      <CardContent className="space-y-5 p-6">
        <div className="flex items-start gap-4">
          {target.coverImageUrl ? (
            <div className="h-24 w-16 shrink-0 overflow-hidden rounded-lg border">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={target.coverImageUrl}
                alt={target.title}
                className="h-full w-full object-cover"
              />
            </div>
          ) : (
            <span className="flex h-24 w-16 shrink-0 items-center justify-center rounded-lg border bg-muted">
              <Icon className="h-6 w-6 text-muted-foreground" aria-hidden="true" />
            </span>
          )}
          <div className="min-w-0 flex-1 space-y-1">
            <Badge variant="outline" className="text-[10px]">
              {targetType}
            </Badge>
            <h3 className="line-clamp-2 text-lg font-semibold tracking-tight">
              {target.title}
            </h3>
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <User className="h-3 w-3" aria-hidden="true" />
              <span>
                {t("by")} {seller.name ?? seller.username}
              </span>
            </div>
          </div>
        </div>

        <div className="space-y-2 border-y py-4">
          <div className="flex items-center justify-between text-sm">
            <span className="text-muted-foreground">{t("subtotal")}</span>
            <span className="font-semibold tabular-nums">
              {formatCurrency(amountCents, currencyCode, locale)}
            </span>
          </div>
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>{t("platformFee")}</span>
            <span className="tabular-nums">
              {formatCurrency(platformFeeCents, currencyCode, locale)}
            </span>
          </div>
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>{t("sellerReceives")}</span>
            <span className="tabular-nums">
              {formatCurrency(sellerNet, currencyCode, locale)}
            </span>
          </div>
        </div>

        <div className="flex items-center justify-between">
          <span className="text-sm font-semibold">{t("total")}</span>
          <span className="text-xl font-bold tabular-nums teal-text">
            {formatCurrency(amountCents, currencyCode, locale)}
          </span>
        </div>

        <div className="flex items-start gap-2 rounded-lg bg-[hsl(var(--teal)/0.08)] p-3 text-xs">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 teal-text" aria-hidden="true" />
          <div>
            <p className="font-medium">{t("secureCheckout")}</p>
            <p className="mt-0.5 text-muted-foreground">{t("secureCheckoutDesc")}</p>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}