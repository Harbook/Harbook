"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useLocale, useTranslations } from "next-intl";
import { DollarSign, Receipt, TrendingUp, Wallet } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { api } from "@/lib/api-client";
// import { Badge, Card, CardContent, Pagination, Skeleton, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui";
import { PageHeader } from "@/components/shared/page-header";
import { ErrorState } from "@/components/shared/error-state";
import { EmptyState } from "@/components/shared/empty-state";
import { RevenueChart } from "@/components/analytics/revenue-chart";
import { formatCurrency, formatDate } from "@/lib/format";
import { Skeleton } from "@/components/ui/skeleton";
import { Card, CardContent } from "@/components/ui/card";
import { Pagination } from "@/components/ui/pagination";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";

interface RevenueSummary {
  totalRevenue: number;
  totalOrders: number;
  totalRefunds: number;
  platformFees: number;
  currencyCode: string;
}

interface WalletRow {
  walletId: string;
  currencyCode: string;
  availableCents: number;
  pendingCents: number;
  lifetimeEarnedCents: number;
}

interface SaleRow {
  id: string;
  number: string;
  status: string;
  amountCents: number;
  platformFeeCents: number;
  sellerNetCents: number;
  currencyCode: string;
  paidAt: string | null;
  createdAt: string;
  buyer: { username: string; name: string | null };
  product: { title: string; slug: string };
}

export default function EarningsPage() {
  const t = useTranslations("earnings");
  const tCommon = useTranslations("common");
  const tWallet = useTranslations("wallet");
  const locale = useLocale();

  const [days, setDays] = useState(30);
  const [page, setPage] = useState(1);

  const revenue = useQuery({
    queryKey: ["earnings", "revenue", days],
    queryFn: () =>
      api.get<{
        summary: RevenueSummary;
        timeSeries: Array<{ date: string; revenue: number; orders: number }>;
      }>("/analytics/revenue", { query: { days } }),
  });

  const wallets = useQuery({
    queryKey: ["wallet", "list"],
    queryFn: () => api.get<{ wallets: WalletRow[] }>("/wallet").then((d) => d.wallets),
  });

  const sales = useQuery({
    queryKey: ["earnings", "sales", page],
    queryFn: () =>
      api.getPage<SaleRow>("/orders", { query: { role: "seller", page, pageSize: 15 } }),
  });

  const summary = revenue.data?.summary;
  const currency = summary?.currencyCode ?? "USD";

  return (
    <div className="space-y-6">
      <PageHeader
        title={t("title")}
        description={t("subtitle")}
        actions={
          <Link
            href="/wallet"
            className="inline-flex h-10 items-center gap-2 rounded-lg border px-4 text-sm font-semibold hover:bg-accent"
          >
            <Wallet className="h-4 w-4" aria-hidden="true" />
            {tWallet("wallet")}
          </Link>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label={t("netRevenue")}
          value={summary ? formatCurrency(summary.totalRevenue, currency, locale) : undefined}
          icon={<DollarSign className="teal-text h-5 w-5" />}
          loading={revenue.isLoading}
        />
        <StatCard
          label={t("orders")}
          value={summary?.totalOrders}
          icon={<Receipt className="ink-text h-5 w-5" />}
          loading={revenue.isLoading}
        />
        <StatCard
          label={t("platformFees")}
          value={summary ? formatCurrency(summary.platformFees, currency, locale) : undefined}
          icon={<TrendingUp className="amber-text h-5 w-5" />}
          loading={revenue.isLoading}
        />
        <StatCard
          label={t("refunds")}
          value={summary ? formatCurrency(summary.totalRefunds, currency, locale) : undefined}
          icon={<Receipt className="vermillion-text h-5 w-5" />}
          loading={revenue.isLoading}
        />
      </div>

      {(wallets.data?.length ?? 0) > 0 && (
        <div className="grid gap-4 sm:grid-cols-2">
          {wallets.data!.map((wallet) => (
            <Card key={wallet.walletId}>
              <CardContent className="flex items-center justify-between p-5">
                <div>
                  <p className="text-xs uppercase tracking-wider text-muted-foreground">
                    {wallet.currencyCode} · {tWallet("available")}
                  </p>
                  <p className="text-2xl font-bold tabular-nums">
                    {formatCurrency(wallet.availableCents, wallet.currencyCode, locale)}
                  </p>
                </div>
                <div className="text-end">
                  <p className="text-xs text-muted-foreground">{tWallet("pending")}</p>
                  <p className="text-sm font-semibold tabular-nums">
                    {formatCurrency(wallet.pendingCents, wallet.currencyCode, locale)}
                  </p>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <Card>
        <CardContent className="p-6">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-semibold">{tCommon("revenueOverTime")}</h2>
            <div className="flex gap-2">
              {[7, 30, 90, 365].map((option) => (
                <button
                  key={option}
                  type="button"
                  onClick={() => setDays(option)}
                  className={`rounded-md px-3 py-1 text-xs font-medium transition-colors ${
                    days === option
                      ? "bg-primary text-primary-foreground"
                      : "bg-secondary text-secondary-foreground"
                  }`}
                >
                  {option}d
                </button>
              ))}
            </div>
          </div>
          {revenue.isLoading ? (
            <Skeleton className="h-48 w-full" />
          ) : revenue.isError ? (
            <ErrorState onRetry={() => void revenue.refetch()} />
          ) : (
            <RevenueChart data={revenue.data?.timeSeries ?? []} currencyCode={currency} />
          )}
        </CardContent>
      </Card>

      <Card>
        <CardContent className="p-0">
          <div className="border-b px-6 py-4">
            <h2 className="font-semibold">{t("recentSales")}</h2>
          </div>
          {sales.isLoading ? (
            <div className="p-6">
              <Skeleton className="h-40 w-full" />
            </div>
          ) : (sales.data?.items.length ?? 0) === 0 ? (
            <EmptyState icon={Receipt} title={t("noSales")} description={t("noSalesDesc")} />
          ) : (
            <>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t("order")}</TableHead>
                    <TableHead>{t("buyer")}</TableHead>
                    <TableHead>{tCommon("status")}</TableHead>
                    <TableHead className="text-end">{t("gross")}</TableHead>
                    <TableHead className="text-end">{t("fee")}</TableHead>
                    <TableHead className="text-end">{t("net")}</TableHead>
                    <TableHead>{t("date")}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {sales.data!.items.map((sale) => (
                    <TableRow key={sale.id}>
                      <TableCell>
                        <p className="font-mono text-xs">{sale.number}</p>
                        <p className="truncate text-xs text-muted-foreground">
                          {sale.product.title}
                        </p>
                      </TableCell>
                      <TableCell className="text-sm">
                        {sale.buyer.name ?? sale.buyer.username}
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant={
                            sale.status === "PAID"
                              ? "success"
                              : sale.status === "REFUNDED"
                                ? "destructive"
                                : "secondary"
                          }
                        >
                          {sale.status}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-end tabular-nums">
                        {formatCurrency(sale.amountCents, sale.currencyCode, locale)}
                      </TableCell>
                      <TableCell className="text-end tabular-nums text-muted-foreground">
                        −{formatCurrency(sale.platformFeeCents, sale.currencyCode, locale)}
                      </TableCell>
                      <TableCell className="teal-text text-end font-semibold tabular-nums">
                        {formatCurrency(sale.sellerNetCents, sale.currencyCode, locale)}
                      </TableCell>
                      <TableCell className="text-sm text-muted-foreground">
                        {formatDate(sale.paidAt ?? sale.createdAt, locale)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              {sales.data!.meta.totalPages > 1 && (
                <div className="border-t p-4">
                  <Pagination
                    page={sales.data!.meta.page}
                    totalPages={sales.data!.meta.totalPages}
                    onPageChange={setPage}
                  />
                </div>
              )}
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function StatCard({
  label,
  value,
  icon,
  loading,
}: {
  label: string;
  value: string | number | undefined;
  icon: React.ReactNode;
  loading: boolean;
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
              {loading ? <Skeleton className="h-7 w-20" /> : (value ?? "—")}
            </p>
          </div>
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-secondary">
            {icon}
          </span>
        </div>
      </CardContent>
    </Card>
  );
}
