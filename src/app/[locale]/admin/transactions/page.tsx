"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useLocale, useTranslations } from "next-intl";
import { Download, RefreshCw, Search } from "lucide-react";
import { api } from "@/lib/api-client";
import { PageHeader } from "@/components/shared/page-header";
import { LoadingState } from "@/components/shared/loading-state";
import { ErrorState } from "@/components/shared/error-state";
import { EmptyState } from "@/components/shared/empty-state";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { formatCurrency, formatDateTime } from "@/lib/format";

interface GatewayInfo {
  key: string;
  name: string;
  logoUrl: string | null;
  mode: string;
  adapter: string;
  isEnabled: boolean;
}

interface TransactionRow {
  id: string;
  type: string;
  status: string;
  amountCents: number;
  currencyCode: string;
  /**
   * CHANGE (dynamic-gateways): the API now returns provider-agnostic aliases
   * alongside the legacy column names. The table reads the aliases.
   */
  providerReference: string | null;
  providerRefundReference: string | null;
  /** Legacy names — kept in the type so older payloads still parse. */
  stripePaymentIntentId?: string | null;
  stripeRefundId?: string | null;
  description: string | null;
  createdAt: string;
  user: { id: string; username: string; name: string | null; email: string } | null;
  order: { id: string; number: string; product: { title: string } } | null;
  gatewayKey: string | null;
  gateway: GatewayInfo | null;
}

const TYPE_VARIANT: Record<
  string,
  "default" | "success" | "warning" | "destructive" | "secondary"
> = {
  PURCHASE: "success",
  SUBSCRIPTION: "default",
  REFUND: "destructive",
  PAYOUT: "secondary",
  FEE: "warning",
  ADJUSTMENT: "secondary",
};

const STATUS_VARIANT: Record<string, "default" | "success" | "warning" | "destructive"> = {
  SUCCEEDED: "success",
  PENDING: "warning",
  FAILED: "destructive",
};

export default function AdminTransactionsPage() {
  const t = useTranslations("admin");
  const tCommon = useTranslations("common");
  const locale = useLocale();

  const [page, setPage] = useState(1);
  const [type, setType] = useState("all");
  const [status, setStatus] = useState("all");
  const [gatewayKey, setGatewayKey] = useState("all");
  const [search, setSearch] = useState("");

  const { data, isLoading, isError, refetch, isFetching } = useQuery({
    queryKey: ["admin", "transactions", page, type, status, gatewayKey],
    queryFn: () =>
      api.getPage<TransactionRow>("/admin/transactions", {
        query: {
          page,
          pageSize: 25,
          ...(type !== "all" ? { type } : {}),
          ...(status !== "all" ? { status } : {}),
          ...(gatewayKey !== "all" ? { gatewayKey } : {}),
        },
      }),
  });

  const rows = data?.items ?? [];
  const meta = data?.meta;

  /** Distinct gateways seen on this page — drives the filter dropdown. */
  const gatewayOptions = Array.from(
    new Map(rows.map((row) => [row.gatewayKey, row.gateway])).entries(),
  ).filter((entry): entry is [string, GatewayInfo] => Boolean(entry[0]) && Boolean(entry[1]));

  const filtered = search.trim()
    ? rows.filter((row) => {
        const needle = search.trim().toLowerCase();
        return (
          (row.user?.username ?? "").toLowerCase().includes(needle) ||
          (row.user?.name ?? "").toLowerCase().includes(needle) ||
          (row.order?.number ?? "").toLowerCase().includes(needle) ||
          (row.order?.product.title ?? "").toLowerCase().includes(needle) ||
          (row.providerReference ?? "").toLowerCase().includes(needle) ||
          (row.description ?? "").toLowerCase().includes(needle)
        );
      })
    : rows;

  return (
    <div className="space-y-6">
      <PageHeader
        title={t("transactions")}
        description={t("transactionsDesc")}
        actions={
          <Button variant="outline" onClick={() => void refetch()} loading={isFetching}>
            <RefreshCw className="me-2 h-4 w-4" aria-hidden="true" />
            {tCommon("refresh")}
          </Button>
        }
      />

      {/* Filters */}
      <div className="flex flex-wrap gap-2">
        <div className="relative min-w-[200px] flex-1">
          <Search
            className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder={t("searchTransactions")}
            aria-label={t("searchTransactions")}
            className="ps-9"
          />
        </div>

        <Select
          value={type}
          onValueChange={(value) => {
            setType(value);
            setPage(1);
          }}
        >
          <SelectTrigger className="w-auto min-w-[150px]">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{t("allTypes")}</SelectItem>
            {Object.keys(TYPE_VARIANT).map((option) => (
              <SelectItem key={option} value={option}>
                {option}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select
          value={status}
          onValueChange={(value) => {
            setStatus(value);
            setPage(1);
          }}
        >
          <SelectTrigger className="w-auto min-w-[140px]">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{t("allStatuses")}</SelectItem>
            {Object.keys(STATUS_VARIANT).map((option) => (
              <SelectItem key={option} value={option}>
                {option}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        {/* CHANGE (dynamic-gateways): filter by provider, resolved from the
            rows themselves — no provider list is hardcoded. */}
        <Select
          value={gatewayKey}
          onValueChange={(value) => {
            setGatewayKey(value);
            setPage(1);
          }}
        >
          <SelectTrigger className="w-auto min-w-[160px]">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{t("allGateways")}</SelectItem>
            {gatewayOptions.map(([key, gateway]) => (
              <SelectItem key={key} value={key}>
                {gateway.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <Card>
        <CardContent className="p-0">
          {isLoading ? (
            <LoadingState />
          ) : isError ? (
            <ErrorState onRetry={() => void refetch()} />
          ) : filtered.length === 0 ? (
            <EmptyState
              icon={Download}
              title={t("noTransactions")}
              description={t("noTransactionsDesc")}
            />
          ) : (
            <>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{tCommon("date")}</TableHead>
                    <TableHead>{t("type")}</TableHead>
                    <TableHead>{tCommon("status")}</TableHead>
                    <TableHead>{t("user")}</TableHead>
                    <TableHead>{t("order")}</TableHead>
                    <TableHead>{t("provider")}</TableHead>
                    <TableHead className="text-end">{tCommon("amount")}</TableHead>
                    <TableHead>{t("reference")}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filtered.map((row) => (
                    <TableRow key={row.id}>
                      <TableCell className="whitespace-nowrap text-sm text-muted-foreground">
                        {formatDateTime(row.createdAt, locale)}
                      </TableCell>
                      <TableCell>
                        <Badge variant={TYPE_VARIANT[row.type] ?? "secondary"}>{row.type}</Badge>
                      </TableCell>
                      <TableCell>
                        <Badge variant={STATUS_VARIANT[row.status] ?? "default"}>
                          {row.status}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-sm">
                        {row.user ? (row.user.name ?? row.user.username) : "—"}
                      </TableCell>
                      <TableCell className="text-sm">
                        {row.order ? (
                          <>
                            <p className="font-mono text-xs">{row.order.number}</p>
                            <p className="truncate text-xs text-muted-foreground">
                              {row.order.product.title}
                            </p>
                          </>
                        ) : (
                          "—"
                        )}
                      </TableCell>
                      <TableCell className="text-xs">
                        {row.gateway ? (
                          <div className="flex items-center gap-1.5">
                            {row.gateway.logoUrl && (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img
                                src={row.gateway.logoUrl}
                                alt=""
                                className="h-4 w-4 rounded object-contain"
                              />
                            )}
                            <span className="font-medium">{row.gateway.name}</span>
                            <Badge
                              variant={row.gateway.mode === "LIVE" ? "success" : "warning"}
                              className="text-[9px]"
                            >
                              {row.gateway.mode}
                            </Badge>
                          </div>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </TableCell>
                      <TableCell className="text-end font-semibold tabular-nums">
                        {formatCurrency(row.amountCents, row.currencyCode, locale)}
                      </TableCell>
                      <TableCell className="max-w-[180px] truncate font-mono text-xs text-muted-foreground">
                        {/* CHANGE (dynamic-gateways): alias first, legacy fallback. */}
                        {row.providerReference ??
                          row.stripePaymentIntentId ??
                          row.providerRefundReference ??
                          row.stripeRefundId ??
                          "—"}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>

              {meta && meta.totalPages > 1 && (
                <div className="border-t p-4">
                  <Pagination
                    page={meta.page}
                    totalPages={meta.totalPages}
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
