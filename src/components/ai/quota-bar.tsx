"use client";

import { useLocale, useTranslations } from "next-intl";
import { Sparkles } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { AiQuota } from "@/hooks/use-quota";

export interface QuotaBarProps {
  quota: AiQuota | undefined;
  loading?: boolean;
  className?: string;
}

function meterTone(ratio: number): string {
  if (ratio >= 0.95) return "bg-[hsl(var(--vermillion))]";
  if (ratio >= 0.75) return "bg-[hsl(var(--amber))]";
  return "bg-gradient-to-r from-[hsl(var(--ink))] via-[hsl(var(--violet))] to-[hsl(var(--teal))]";
}

export function QuotaBar({ quota, loading = false, className }: QuotaBarProps) {
  const t = useTranslations("ai");
  const locale = useLocale();

  if (loading || !quota) {
    return (
      <div className={cn("space-y-2", className)}>
        <Skeleton className="h-4 w-32" />
        <Skeleton className="h-2 w-full" />
      </div>
    );
  }

  const requestRatio = quota.requestsLimit > 0 ? quota.requestsUsed / quota.requestsLimit : 1;
  const tokenRatio = quota.tokensLimit > 0 ? quota.tokensUsed / quota.tokensLimit : 1;

  return (
    <div className={cn("space-y-3", className)}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          <Sparkles className="h-3.5 w-3.5 text-[hsl(var(--violet))]" aria-hidden="true" />
          {t("quota")}
        </span>
        <Badge variant={quota.enabled ? "secondary" : "warning"} className="text-[10px]">
          {quota.planName ?? t("freeTier")}
        </Badge>
      </div>

      <div className="space-y-1.5">
        <div className="flex items-baseline justify-between text-xs">
          <span className="text-muted-foreground">{t("requests")}</span>
          <span className="font-semibold tabular-nums">
            {quota.requestsUsed} / {quota.requestsLimit}
          </span>
        </div>
        <div className="h-1.5 overflow-hidden rounded-full bg-muted">
          <div
            className={cn(
              "h-full rounded-full transition-all duration-500",
              meterTone(requestRatio),
            )}
            style={{ width: `${Math.min(100, requestRatio * 100)}%` }}
          />
        </div>
      </div>

      <div className="space-y-1.5">
        <div className="flex items-baseline justify-between text-xs">
          <span className="text-muted-foreground">{t("tokens")}</span>
          <span className="font-semibold tabular-nums">
            {quota.tokensUsed.toLocaleString(locale)} / {quota.tokensLimit.toLocaleString(locale)}
          </span>
        </div>
        <div className="h-1.5 overflow-hidden rounded-full bg-muted">
          <div
            className={cn("h-full rounded-full transition-all duration-500", meterTone(tokenRatio))}
            style={{ width: `${Math.min(100, tokenRatio * 100)}%` }}
          />
        </div>
      </div>

      <p className="text-[11px] text-muted-foreground">
        {t("resetsOn", { date: formatDate(quota.resetAt, locale) })}
      </p>
    </div>
  );
}
