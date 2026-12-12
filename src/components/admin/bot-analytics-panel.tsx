"use client";

import { useQuery } from "@tanstack/react-query";
import { useLocale, useTranslations } from "next-intl";
import { Activity, CheckCircle2, Clock, XCircle } from "lucide-react";
import { api } from "@/lib/api-client";
import { Skeleton } from "@/components/ui/skeleton";
import { Card, CardContent } from "@/components/ui/card";
import { formatCompact } from "@/lib/format";

interface BotAnalytics {
  totalReviews: number;
  totalMerges: number;
  totalFailures: number;
  averageReviewTime: number;
  successRate: number;
  recentActivity: Array<{
    date: string;
    reviews: number;
    merges: number;
    failures: number;
  }>;
}

export function BotAnalyticsPanel() {
  const t = useTranslations("admin.bot");
  const locale = useLocale();

  const { data, isLoading } = useQuery({
    queryKey: ["admin", "bot", "analytics"],
    queryFn: () =>
      api.get<{ analytics: BotAnalytics }>("/admin/bot/analytics").then((d) => d.analytics),
    refetchInterval: 60_000,
  });

  if (isLoading) {
    return (
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <Card key={i}>
            <CardContent className="p-5">
              <Skeleton className="h-20 w-full" />
            </CardContent>
          </Card>
        ))}
      </div>
    );
  }

  if (!data) return null;

  const stats = [
    {
      label: t("totalReviews"),
      value: formatCompact(data.totalReviews, locale),
      icon: Activity,
      tone: "ink-text",
    },
    {
      label: t("totalMerges"),
      value: formatCompact(data.totalMerges, locale),
      icon: CheckCircle2,
      tone: "teal-text",
    },
    {
      label: t("totalFailures"),
      value: formatCompact(data.totalFailures, locale),
      icon: XCircle,
      tone: "vermillion-text",
    },
    {
      label: t("successRate"),
      value: `${data.successRate.toFixed(1)}%`,
      icon: Clock,
      tone: "amber-text",
    },
  ];

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {stats.map((stat) => {
          const Icon = stat.icon;
          return (
            <Card key={stat.label}>
              <CardContent className="flex items-start justify-between gap-3 p-5">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-medium uppercase tracking-wider text-muted-foreground">
                    {stat.label}
                  </p>
                  <p className="mt-2 text-2xl font-bold tabular-nums">{stat.value}</p>
                </div>
                <span
                  className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-secondary`}
                >
                  <Icon className={`h-5 w-5 ${stat.tone}`} aria-hidden="true" />
                </span>
              </CardContent>
            </Card>
          );
        })}
      </div>

      <Card>
        <CardContent className="p-6">
          <h3 className="mb-4 font-semibold">{t("recentActivity")}</h3>
          <div className="space-y-2">
            {data.recentActivity.slice(-7).map((day) => (
              <div
                key={day.date}
                className="flex items-center justify-between border-b pb-2 last:border-0"
              >
                <span className="text-sm text-muted-foreground">{day.date}</span>
                <div className="flex gap-4 text-sm">
                  <span className="tabular-nums">
                    <Activity className="me-1 inline h-3 w-3" />
                    {day.reviews}
                  </span>
                  <span className="tabular-nums">
                    <CheckCircle2 className="teal-text me-1 inline h-3 w-3" />
                    {day.merges}
                  </span>
                  <span className="tabular-nums">
                    <XCircle className="vermillion-text me-1 inline h-3 w-3" />
                    {day.failures}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
