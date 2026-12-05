"use client";

import { useLocale, useTranslations } from "next-intl";
import { Check, Sparkles } from "lucide-react";
import { Badge, Button, Card, CardContent } from "@/components/ui";
import { formatCurrency } from "@/lib/format";
import { cn } from "@/lib/utils";
// import { PLAN_FEATURE_CATALOG } from "@/config/features";

export interface PricingPlan {
  id: string;
  key: string;
  name: string;
  description: string | null;
  features: string[];
  aiMonthlyRequests: number;
  maxBooks: number;
  maxDrafts: number;
  platformFeeBps: number;
  trialDays: number;
  isFeatured: boolean;
  isActive: boolean;
  prices: Array<{
    currencyCode: string;
    interval: "MONTH" | "YEAR";
    amountCents: number;
  }>;
}

export interface PricingCardProps {
  plan: PricingPlan;
  currencyCode: string;
  interval: "MONTH" | "YEAR";
  isCurrent?: boolean;
  onSelect(planId: string): void;
  loading?: boolean;
  disabled?: boolean;
}

export function PricingCard({
  plan,
  currencyCode,
  interval,
  isCurrent = false,
  onSelect,
  loading = false,
  disabled = false,
}: PricingCardProps) {
  const t = useTranslations("pricing");
  const tFeatures = useTranslations("planFeatures");
  const tLimits = useTranslations("planLimits");
  const locale = useLocale();

  const price = plan.prices.find((p) => p.currencyCode === currencyCode && p.interval === interval);

  const yearlySaving = (() => {
    const monthly = plan.prices.find(
      (p) => p.currencyCode === currencyCode && p.interval === "MONTH",
    );
    const yearly = plan.prices.find(
      (p) => p.currencyCode === currencyCode && p.interval === "YEAR",
    );
    if (!monthly || !yearly || monthly.amountCents === 0) return null;
    const monthlyPerYear = monthly.amountCents * 12;
    const saving = monthlyPerYear - yearly.amountCents;
    return saving > 0 ? Math.round((saving / monthlyPerYear) * 100) : null;
  })();

  const featured = plan.isFeatured;

  return (
    <Card
      className={cn(
        "ink-card relative flex h-full flex-col",
        featured && "border-[hsl(var(--ink)/0.6)] shadow-lg shadow-[hsl(var(--ink)/0.12)]",
        isCurrent && "border-[hsl(var(--teal)/0.5)]",
      )}
    >
      {featured && (
        <span className="absolute -top-3 start-6 inline-flex items-center gap-1 rounded-full bg-[hsl(var(--amber))] px-3 py-1 text-[11px] font-bold text-[hsl(var(--warning-foreground))]">
          <Sparkles className="h-3 w-3" aria-hidden="true" />
          {t("mostPopular")}
        </span>
      )}
      {isCurrent && (
        <span className="absolute -top-3 end-6 rounded-full bg-[hsl(var(--teal))] px-3 py-1 text-[11px] font-bold text-[hsl(var(--teal)/var(--tw-text-opacity,1))] text-white">
          {t("currentPlan")}
        </span>
      )}

      <CardContent className="flex flex-1 flex-col gap-5 p-6">
        <div>
          <h3 className="text-xl font-semibold tracking-tight">{plan.name}</h3>
          {plan.description && (
            <p className="mt-1 text-sm text-muted-foreground">{plan.description}</p>
          )}
        </div>

        <div className="border-y py-4">
          {price ? (
            <div className="flex items-baseline gap-1">
              <span className="text-4xl font-bold tabular-nums">
                {formatCurrency(price.amountCents, price.currencyCode, locale)}
              </span>
              <span className="text-sm text-muted-foreground">
                {interval === "MONTH" ? t("perMonth") : t("perYear")}
              </span>
            </div>
          ) : (
            <div className="text-2xl font-semibold text-muted-foreground">—</div>
          )}
          {interval === "YEAR" && yearlySaving && (
            <p className="teal-text mt-1 text-xs font-medium">Save {yearlySaving}% vs monthly</p>
          )}
          {plan.trialDays > 0 && (
            <p className="mt-1 text-xs text-muted-foreground">{plan.trialDays}-day free trial</p>
          )}
        </div>

        <ul className="space-y-2 text-sm">
          <li className="flex items-start gap-2">
            <Check className="teal-text mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              {tLimits("aiMonthlyRequests")}:{" "}
              <span className="font-semibold tabular-nums">{plan.aiMonthlyRequests}</span>
            </span>
          </li>
          <li className="flex items-start gap-2">
            <Check className="teal-text mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              {tLimits("maxBooks")}:{" "}
              <span className="font-semibold tabular-nums">{plan.maxBooks}</span>
            </span>
          </li>
          <li className="flex items-start gap-2">
            <Check className="teal-text mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              {tLimits("platformFeeBps")}:{" "}
              <span className="font-semibold tabular-nums">
                {(plan.platformFeeBps / 100).toFixed(2)}%
              </span>
            </span>
          </li>
          {plan.features.map((f) => (
            <li key={f} className="flex items-start gap-2">
              <Check className="ink-text mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{tFeatures(f as never)}</span>
            </li>
          ))}
        </ul>

        <div className="mt-auto">
          {isCurrent ? (
            <Badge variant="success" className="w-full justify-center py-2">
              {t("currentPlan")}
            </Badge>
          ) : price ? (
            <Button
              className="w-full"
              variant={featured ? "default" : "outline"}
              onClick={() => onSelect(plan.id)}
              loading={loading}
              disabled={disabled}
            >
              {t("subscribe")}
            </Button>
          ) : (
            <Button className="w-full" variant="outline" disabled>
              {t("comingSoon") ?? "Coming soon"}
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
