"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useLocale, useTranslations } from "next-intl";
import { Landmark, TrendingDown, TrendingUp } from "lucide-react";
import { api } from "@/lib/api-client";
import {
  Badge,
  Button,
  Card,
  CardContent,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui";
import { PageHeader } from "@/components/shared/page-header";
import { LoadingState } from "@/components/shared/loading-state";
import { ErrorState } from "@/components/shared/error-state";
import { EmptyState } from "@/components/shared/empty-state";
import { formatCurrency } from "@/lib/format";

interface FeeRow {
  gatewayKey: string | null;
  gatewayName: string | null;
  logoUrl: string | null;
  mode: string | null;
  isEnabled: boolean;
  currencyCode: string;
  orders: number;
  grossCents: number;
  gatewayFeeCents: number;
  platformFeeCents: number;
  sellerNetCents: number;
  refundedCents: number;
  netMarginCents: number;
  effectiveBps: number;
}

const RANGES = [7, 30, 90, 365];

export default function AdminFinancePage() {
  const t = useTranslations("admin");
  const locale = useLocale();
  const [days, setDays] = useState(30);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["admin", "gateway-fees", days],
    queryFn: () => api.get<{ rows: FeeRow[] }>("/admin/gateway-fees", { query: { days } }),
  });

  const rows = data?.rows ?? [];

  // Totals are per currency: summing different currencies would be meaningless.
  const totals = new Map<
    string,
    { gross: number; fees: number; commission: number; margin: number }
  >();
  for (const row of rows) {
    const current = totals.get(row.currencyCode) ?? { gross: 0, fees: 0, commission: 0, margin: 0 };
    current.gross += row.grossCents;
    current.fees += row.gatewayFeeCents;
    current.commission += row.platformFeeCents;
    current.margin += row.netMarginCents;
    totals.set(row.currencyCode, current);
  }

  return (
    <div className="space-y-6">
      <PageHeader title={t("financeTitle")} description={t("financeDesc")} />

      <div className="flex flex-wrap items-center gap-2">
        {RANGES.map((range) => (
          <Button
            key={range}
            size="sm"
            variant={days === range ? "default" : "outline"}
            onClick={() => setDays(range)}
          >
            {t("rangeDays", { days: range })}
          </Button>
        ))}
      </div>

      {isLoading ? (
        <LoadingState />
      ) : isError ? (
        <ErrorState onRetry={() => void refetch()} />
      ) : rows.length === 0 ? (
        <EmptyState
          icon={Landmark}
          title={t("noFinanceData")}
          description={t("noFinanceDataDesc")}
        />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {[...totals.entries()].map(([currency, sum]) => (
              <Card key={currency}>
                <CardContent className="space-y-3 p-5">
                  <div className="flex items-center justify-between">
                    <p className="text-xs uppercase tracking-wider text-muted-foreground">
                      {currency}
                    </p>
                    <Badge variant={sum.margin >= 0 ? "success" : "destructive"}>
                      {sum.margin >= 0 ? (
                        <TrendingUp className="me-1 h-3 w-3" aria-hidden="true" />
                      ) : (
                        <TrendingDown className="me-1 h-3 w-3" aria-hidden="true" />
                      )}
                      {t("netMargin")}
                    </Badge>
                  </div>
                  <p className="text-2xl font-bold tabular-nums">
                    {formatCurrency(sum.margin, currency, locale)}
                  </p>
                  <dl className="space-y-1 border-t pt-3 text-xs">
                    <div className="flex justify-between">
                      <dt className="text-muted-foreground">{t("grossVolume")}</dt>
                      <dd className="tabular-nums">
                        {formatCurrency(sum.gross, currency, locale)}
                      </dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-muted-foreground">{t("platformCommission")}</dt>
                      <dd className="tabular-nums">
                        {formatCurrency(sum.commission, currency, locale)}
                      </dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-muted-foreground">{t("providerCost")}</dt>
                      <dd className="tabular-nums text-destructive">
                        −{formatCurrency(sum.fees, currency, locale)}
                      </dd>
                    </div>
                  </dl>
                </CardContent>
              </Card>
            ))}
          </div>

          <Card>
            <CardContent className="p-0">
              <div className="border-b px-6 py-4">
                <h3 className="text-sm font-semibold">{t("perGateway")}</h3>
                <p className="text-xs text-muted-foreground">{t("perGatewayDesc")}</p>
              </div>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t("gateways")}</TableHead>
                    <TableHead>{t("orders")}</TableHead>
                    <TableHead className="text-end">{t("grossVolume")}</TableHead>
                    <TableHead className="text-end">{t("providerCost")}</TableHead>
                    <TableHead className="text-end">{t("effectiveRate")}</TableHead>
                    <TableHead className="text-end">{t("netMargin")}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.map((row) => (
                    <TableRow key={`${row.gatewayKey ?? "none"}-${row.currencyCode}`}>
                      <TableCell>
                        <div className="flex items-center gap-2">
                          {row.logoUrl ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={row.logoUrl}
                              alt=""
                              className="h-5 w-5 rounded object-contain"
                            />
                          ) : (
                            <Landmark
                              className="h-4 w-4 text-muted-foreground"
                              aria-hidden="true"
                            />
                          )}
                          <div className="min-w-0">
                            <p className="truncate text-sm font-medium">
                              {row.gatewayName ?? t("unattributed")}
                            </p>
                            <p className="text-[11px] text-muted-foreground">
                              {row.currencyCode}
                              {row.mode ? ` · ${row.mode}` : ""}
                            </p>
                          </div>
                        </div>
                      </TableCell>
                      <TableCell className="tabular-nums">{row.orders}</TableCell>
                      <TableCell className="text-end tabular-nums">
                        {formatCurrency(row.grossCents, row.currencyCode, locale)}
                      </TableCell>
                      <TableCell className="text-end tabular-nums text-destructive">
                        {formatCurrency(row.gatewayFeeCents, row.currencyCode, locale)}
                      </TableCell>
                      <TableCell className="text-end tabular-nums">
                        {(row.effectiveBps / 100).toFixed(2)}%
                      </TableCell>
                      <TableCell
                        className={`text-end tabular-nums ${
                          row.netMarginCents >= 0 ? "teal-text" : "text-destructive"
                        }`}
                      >
                        {formatCurrency(row.netMarginCents, row.currencyCode, locale)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
