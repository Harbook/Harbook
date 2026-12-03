"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useLocale, useTranslations } from "next-intl";
import { BarChart3, BookOpen, Eye, FileText, Heart, Users } from "lucide-react";
import { api } from "@/lib/api-client";
// import { Badge, Card, CardContent, Skeleton } from "@/components/ui";
import { PageHeader } from "@/components/shared/page-header";
import { ErrorState } from "@/components/shared/error-state";
import { RevenueChart } from "@/components/analytics/revenue-chart";
import { TopItems, type TopItem } from "@/components/analytics/top-items";
import { ViewsChart } from "@/components/analytics/views-chart";
import { formatCompact } from "@/lib/format";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

interface AuthorStats {
  totalViews: number;
  totalLikes: number;
  totalComments: number;
  totalRevenue: number;
  articleCount: number;
  bookCount: number;
  followerCount: number;
}

interface AnalyticsResponse {
  stats: AuthorStats;
  revenueTimeSeries: Array<{ date: string; revenue: number; orders: number }>;
  viewsTimeSeries: Array<{ date: string; views: number }>;
  topContent: { items: TopItem[] };
}

export default function AnalyticsPage() {
  const t = useTranslations("admin");
  const tCommon = useTranslations("common");
  const locale = useLocale();

  const [days, setDays] = useState(30);
  const [sort, setSort] = useState<"views" | "likes" | "revenue">("views");

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["analytics", days, sort],
    queryFn: () => api.get<AnalyticsResponse>("/analytics/author", { query: { days, sort } }),
  });

  const stats = data?.stats;

  return (
    <div className="space-y-6">
      <PageHeader title={t("dashboard")} description={t("dashboardDesc")} />

      {isError && <ErrorState onRetry={() => void refetch()} />}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label={tCommon("totalViews")}
          value={stats ? formatCompact(stats.totalViews, locale) : undefined}
          icon={<Eye className="ink-text h-5 w-5" />}
          isLoading={isLoading}
        />
        <StatCard
          label={tCommon("totalLikes")}
          value={stats ? formatCompact(stats.totalLikes, locale) : undefined}
          icon={<Heart className="vermillion-text h-5 w-5" />}
          isLoading={isLoading}
        />
        <StatCard
          label={t("followers")}
          value={stats ? formatCompact(stats.followerCount, locale) : undefined}
          icon={<Users className="teal-text h-5 w-5" />}
          isLoading={isLoading}
        />
        <StatCard
          label={tCommon("published")}
          value={stats ? stats.articleCount + stats.bookCount : undefined}
          hint={stats ? `${stats.articleCount} · ${stats.bookCount}` : undefined}
          icon={<FileText className="amber-text h-5 w-5" />}
          isLoading={isLoading}
        />
      </div>

      <Card>
        <CardContent className="p-6">
          <div className="mb-4 flex items-center justify-between">
            <h3 className="font-semibold">{tCommon("revenueOverTime")}</h3>
            <div className="flex gap-2">
              {[7, 30, 90].map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setDays(d)}
                  className={`rounded-md px-3 py-1 text-xs font-medium transition-colors ${
                    days === d
                      ? "bg-primary text-primary-foreground"
                      : "bg-secondary text-secondary-foreground"
                  }`}
                >
                  {d}d
                </button>
              ))}
            </div>
          </div>
          {isLoading ? (
            <Skeleton className="h-48 w-full" />
          ) : (
            <RevenueChart data={data?.revenueTimeSeries ?? []} currencyCode="USD" />
          )}
        </CardContent>
      </Card>

      <Card>
        <CardContent className="p-6">
          <div className="mb-4 flex items-center justify-between">
            <h3 className="font-semibold">{tCommon("views")}</h3>
            <div className="flex gap-2">
              {[7, 30, 90].map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setDays(d)}
                  className={`rounded-md px-3 py-1 text-xs font-medium transition-colors ${
                    days === d
                      ? "bg-primary text-primary-foreground"
                      : "bg-secondary text-secondary-foreground"
                  }`}
                >
                  {d}d
                </button>
              ))}
            </div>
          </div>
          {isLoading ? (
            <Skeleton className="h-48 w-full" />
          ) : (
            <ViewsChart data={data?.viewsTimeSeries ?? []} />
          )}
        </CardContent>
      </Card>

      <Card>
        <CardContent className="p-6">
          <div className="mb-4 flex items-center justify-between">
            <h3 className="font-semibold">{tCommon("topContent")}</h3>
            <div className="flex gap-2">
              {(["views", "likes", "revenue"] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setSort(s)}
                  className={`rounded-md px-3 py-1 text-xs font-medium transition-colors ${
                    sort === s
                      ? "bg-primary text-primary-foreground"
                      : "bg-secondary text-secondary-foreground"
                  }`}
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
          {isLoading ? (
            <Skeleton className="h-48 w-full" />
          ) : (
            <TopItems items={data?.topContent.items ?? []} />
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function StatCard({
  label,
  value,
  hint,
  icon,
  isLoading,
}: {
  label: string;
  value: string | number | undefined;
  hint?: string;
  icon: React.ReactNode;
  isLoading: boolean;
}) {
  return (
    <Card>
      <CardContent className="p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-medium uppercase tracking-wider text-muted-foreground">
              {label}
            </p>
            <p className="mt-2 text-2xl font-bold tabular-nums">
              {isLoading ? <Skeleton className="h-7 w-20" /> : (value ?? "—")}
            </p>
            {hint && <p className="mt-0.5 text-[11px] text-muted-foreground">{hint}</p>}
          </div>
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-secondary">
            {icon}
          </span>
        </div>
      </CardContent>
    </Card>
  );
}
