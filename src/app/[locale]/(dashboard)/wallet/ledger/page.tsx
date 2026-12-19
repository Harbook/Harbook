"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useLocale, useTranslations } from "next-intl";
import { useSearchParams } from "next/navigation";
import { api } from "@/lib/api-client";
import { PageHeader } from "@/components/shared/page-header";
import { LoadingState } from "@/components/shared/loading-state";
import { ErrorState } from "@/components/shared/error-state";
import { formatCurrency, formatRelativeTime } from "@/lib/format";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Pagination } from "@/components/ui/pagination";
import { Badge } from "@/components/ui/badge";

interface LedgerEntry {
  id: string;
  type: string;
  amountCents: number;
  balanceAfterCents: number;
  referenceType: string | null;
  referenceId: string | null;
  description: string | null;
  createdAt: string;
}

interface WalletRow {
  walletId: string;
  currencyCode: string;
}

export default function WalletLedgerPage() {
  const t = useTranslations("wallet");
  const locale = useLocale();
  const searchParams = useSearchParams();
  const walletId = searchParams.get("walletId") ?? undefined;
  const [page, setPage] = useState(1);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["wallet", "ledger", walletId, page],
    queryFn: () =>
      api.getPage<LedgerEntry>("/wallet/ledger", {
        query: { page, pageSize: 25, walletId },
      }),
  });

  /**
   * CHANGE (wallet): resolve the real wallet currency.
   * The amounts used to be formatted with a hardcoded "USD", so an EGP or EUR
   * wallet displayed the wrong symbol and the wrong scale. Shares the cache
   * key with the wallet page, so this adds no extra round trip in practice.
   */
  const wallets = useQuery({
    queryKey: ["wallet", "list"],
    queryFn: () => api.get<{ wallets: WalletRow[] }>("/wallet").then((d) => d.wallets),
    staleTime: 60_000,
  });

  const currencyCode =
    wallets.data?.find((wallet) => wallet.walletId === walletId)?.currencyCode ??
    wallets.data?.[0]?.currencyCode ??
    "USD";

  return (
    <div className="space-y-6">
      <PageHeader title={t("ledger")} description={t("ledgerDesc")} />

      {isLoading ? (
        <LoadingState />
      ) : isError ? (
        <ErrorState onRetry={() => void refetch()} />
      ) : (
        <>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("date")}</TableHead>
                <TableHead>{t("type")}</TableHead>
                <TableHead>{t("reference")}</TableHead>
                <TableHead className="text-end">{t("amount")}</TableHead>
                <TableHead className="text-end">{t("balance")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {(data?.items ?? []).map((entry) => (
                <TableRow key={entry.id}>
                  <TableCell className="text-sm text-muted-foreground">
                    {formatRelativeTime(entry.createdAt, locale)}
                  </TableCell>
                  <TableCell>
                    <Badge variant={entry.amountCents >= 0 ? "success" : "destructive"}>
                      {entry.type}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-sm text-muted-foreground">
                    {entry.referenceType
                      ? `${entry.referenceType}${entry.referenceId ? ` #${entry.referenceId.slice(0, 8)}` : ""}`
                      : "—"}
                    {entry.description && <p className="mt-0.5 text-xs">{entry.description}</p>}
                  </TableCell>
                  <TableCell
                    className={`text-end tabular-nums ${entry.amountCents >= 0 ? "teal-text" : "vermillion-text"}`}
                  >
                    {entry.amountCents >= 0 ? "+" : ""}
                    {formatCurrency(Math.abs(entry.amountCents), currencyCode, locale)}
                  </TableCell>
                  <TableCell className="text-end tabular-nums">
                    {formatCurrency(entry.balanceAfterCents, currencyCode, locale)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>

          {data?.meta && data.meta.totalPages > 1 && (
            <Pagination
              page={data.meta.page}
              totalPages={data.meta.totalPages}
              onPageChange={setPage}
            />
          )}
        </>
      )}
    </div>
  );
}
