"use client";

import { useQuery } from "@tanstack/react-query";
import { useLocale, useTranslations } from "next-intl";
import { BookOpen, FileText, Flag, Scale, ShoppingCart, Users, Wallet } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { api } from "@/lib/api-client";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { PageHeader } from "@/components/shared/page-header";
import { ErrorState } from "@/components/shared/error-state";
import { RevenueChart } from "@/components/analytics/revenue-chart";
import { BotStatusCard } from "@/components/admin/bot-status-card";
import { formatCompact, formatCurrency } from "@/lib/format";

interface AdminDashboardStats {
  totalUsers: number;
  totalAuthors: number;
  totalArticles: number;
  totalBooks: number;
  totalOrders: number;
  grossRevenueCents: number;
  platformFeesCents: number;
  pendingPayouts: number;
  openReports: number;
  openDmcaCases: number;
  last7Days: {
    orders: number;
    newUsers: number;
    grossRevenueCents: number;
    platformFeesCents: number;
  };
  revenueTimeSeries: Array<{ date: string; revenue: number; orders: number }>;
}

export default function AdminDashboardPage() {
  const t = useTranslations("admin");
  const tCommon = useTranslations("common");
  const locale = useLocale();

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["admin", "dashboard"],
    queryFn: () => api.get<{ stats: AdminDashboardStats }>("/admin/dashboard").then((d) => d.stats),
    refetchInterval: 60_000,
  });

  return (
    <div className="space-y-6">
      <PageHeader title={t("dashboard")} description={t("dashboardDesc")} />

      {isError && <ErrorState onRetry={() => void refetch()} />}

      {/* ── Main Stats Grid ── */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label={t("totalUsers")}
          value={data ? formatCompact(data.totalUsers, locale) : undefined}
          icon={<Users className="ink-text h-5 w-5" />}
          href="/admin/users"
          isLoading={isLoading}
        />
        <StatCard
          label={t("totalAuthors")}
          value={data ? formatCompact(data.totalAuthors, locale) : undefined}
          icon={<FileText className="teal-text h-5 w-5" />}
          href="/admin/authors"
          isLoading={isLoading}
        />
        <StatCard
          label={t("totalPublications")}
          value={data ? formatCompact(data.totalArticles + data.totalBooks, locale) : undefined}
          subtitle={data ? `${data.totalArticles} · ${data.totalBooks}` : undefined}
          icon={<BookOpen className="amber-text h-5 w-5" />}
          href="/admin/publications"
          isLoading={isLoading}
        />
        <StatCard
          label={t("totalOrders")}
          value={data ? formatCompact(data.totalOrders, locale) : undefined}
          icon={<ShoppingCart className="vermillion-text h-5 w-5" />}
          href="/admin/transactions"
          isLoading={isLoading}
        />
      </div>

      {/* ── Bot Status Section (Added Here) ── */}
      <section className="space-y-3">
        <h2 className="text-lg font-semibold tracking-tight">{t("botSection") ?? "Harbook Bot"}</h2>
        <BotStatusCard />
      </section>

      {/* ── Revenue & Activity Grid ── */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardContent className="p-6">
            <h3 className="mb-4 font-semibold">{tCommon("revenueOverTime")}</h3>
            {isLoading ? (
              <Skeleton className="h-48 w-full" />
            ) : (
              <RevenueChart data={data?.revenueTimeSeries ?? []} currencyCode="USD" />
            )}
          </CardContent>
        </Card>

        <Card>
          <CardContent className="space-y-3 p-6">
            <h3 className="font-semibold">{t("last7Days.title")}</h3>
            {isLoading ? (
              <div className="space-y-2">
                <Skeleton className="h-8 w-full" />
                <Skeleton className="h-8 w-full" />
                <Skeleton className="h-8 w-full" />
                <Skeleton className="h-8 w-full" />
              </div>
            ) : (
              <>
                <Row
                  label={t("last7Days.newOrders")}
                  value={data?.last7Days.orders.toLocaleString(locale) ?? "0"}
                />
                <Row
                  label={t("last7Days.newUsers")}
                  value={data?.last7Days.newUsers.toLocaleString(locale) ?? "0"}
                />
                <Row
                  label={t("last7Days.grossRevenue")}
                  value={
                    data ? formatCurrency(data.last7Days.grossRevenueCents, "USD", locale) : "$0"
                  }
                  tone="teal-text"
                />
                <Row
                  label={t("last7Days.platformFees")}
                  value={
                    data ? formatCurrency(data.last7Days.platformFeesCents, "USD", locale) : "$0"
                  }
                  tone="amber-text"
                />
              </>
            )}
          </CardContent>
        </Card>
      </div>

      {/* ── Quick Actions Grid ── */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <ActionCard
          icon={<Wallet className="ink-text h-5 w-5" />}
          label={t("pendingPayouts")}
          value={data?.pendingPayouts ?? 0}
          href="/admin/payouts"
          highlight={(data?.pendingPayouts ?? 0) > 0}
          isLoading={isLoading}
        />
        <ActionCard
          icon={<Flag className="amber-text h-5 w-5" />}
          label={t("openReports")}
          value={data?.openReports ?? 0}
          href="/admin/reports"
          highlight={(data?.openReports ?? 0) > 0}
          isLoading={isLoading}
        />
        <ActionCard
          icon={<Scale className="vermillion-text h-5 w-5" />}
          label={t("dmca")}
          value={data?.openDmcaCases ?? 0}
          href="/admin/dmca"
          highlight={(data?.openDmcaCases ?? 0) > 0}
          isLoading={isLoading}
        />
      </div>
    </div>
  );
}

function StatCard({
  label,
  value,
  subtitle,
  icon,
  href,
  isLoading,
}: {
  label: string;
  value: string | undefined;
  subtitle?: string;
  icon: React.ReactNode;
  href: string;
  isLoading: boolean;
}) {
  return (
    <Link href={href}>
      <Card className="ink-card-hover h-full">
        <CardContent className="flex items-start justify-between gap-3 p-5">
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-medium uppercase tracking-wider text-muted-foreground">
              {label}
            </p>
            <p className="mt-2 text-2xl font-bold tabular-nums">
              {isLoading ? <Skeleton className="h-7 w-20" /> : (value ?? "—")}
            </p>
            {subtitle && <p className="mt-0.5 text-[11px] text-muted-foreground">{subtitle}</p>}
          </div>
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-secondary">
            {icon}
          </span>
        </CardContent>
      </Card>
    </Link>
  );
}

function Row({ label, value, tone }: { label: string; value: string; tone?: string }) {
  return (
    <div className="flex items-center justify-between border-b border-dashed py-2 last:border-0">
      <span className="text-sm text-muted-foreground">{label}</span>
      <span className={`text-sm font-semibold tabular-nums ${tone ?? ""}`}>{value}</span>
    </div>
  );
}

function ActionCard({
  icon,
  label,
  value,
  href,
  highlight = false,
  isLoading,
}: {
  icon: React.ReactNode;
  label: string;
  value: number;
  href: string;
  highlight?: boolean;
  isLoading: boolean;
}) {
  return (
    <Link href={href}>
      <Card
        className={`ink-card-hover h-full ${highlight ? "border-[hsl(var(--amber)/0.5)]" : ""}`}
      >
        <CardContent className="flex items-center gap-3 p-5">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-secondary">
            {icon}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-medium uppercase tracking-wider text-muted-foreground">
              {label}
            </p>
            <p className="mt-1 text-2xl font-bold tabular-nums">
              {isLoading ? <Skeleton className="h-7 w-12" /> : value}
            </p>
          </div>
          {highlight && value > 0 && <Badge variant="warning">{value}</Badge>}
        </CardContent>
      </Card>
    </Link>
  );
}
