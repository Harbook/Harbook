"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useLocale, useTranslations } from "next-intl";
import { api } from "@/lib/api-client";
// import { Badge, Pagination, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui";
import { PageHeader } from "@/components/shared/page-header";
import { LoadingState } from "@/components/shared/loading-state";
import { ErrorState } from "@/components/shared/error-state";
import { formatCurrency, formatDate } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Pagination } from "@/components/ui/pagination";
interface PayoutRow {
  id: string;
  walletId: string;
  amountCents: number;
  currencyCode: string;
  status: string;
  failureReason: string | null;
  adminNote: string | null;
  requestedAt: string;
  processedAt: string | null;
}

export default function WalletPayoutsPage() {
  const t = useTranslations("wallet");
  const locale = useLocale();
  const [page, setPage] = useState(1);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["wallet", "payouts", page],
    queryFn: () =>
      api.getPage<PayoutRow>("/wallet/payouts", { query: { page, pageSize: 20, mine: true } }),
  });

  const statusVariant: Record<
    string,
    "default" | "secondary" | "warning" | "success" | "destructive"
  > = {
    REQUESTED: "warning",
    APPROVED: "default",
    PROCESSING: "secondary",
    PAID: "success",
    REJECTED: "destructive",
    FAILED: "destructive",
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title={t("payouts") ?? "Payouts"}
        description={t("payoutsDesc") ?? "Your payout history."}
      />

      {isLoading ? (
        <LoadingState />
      ) : isError ? (
        <ErrorState onRetry={() => void refetch()} />
      ) : (data?.items.length ?? 0) === 0 ? (
        <div className="py-12 text-center text-sm text-muted-foreground">
          {t("noPayouts") ?? "No payouts yet."}
        </div>
      ) : (
        <>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("date")}</TableHead>
                <TableHead>{t("amount")}</TableHead>
                <TableHead>{t("status") ?? "Status"}</TableHead>
                <TableHead>{t("notes") ?? "Notes"}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data!.items.map((payout) => (
                <TableRow key={payout.id}>
                  <TableCell className="text-sm text-muted-foreground">
                    {formatDate(payout.requestedAt, locale)}
                  </TableCell>
                  <TableCell className="tabular-nums">
                    {formatCurrency(payout.amountCents, payout.currencyCode, locale)}
                  </TableCell>
                  <TableCell>
                    <Badge variant={statusVariant[payout.status] ?? "secondary"}>
                      {payout.status}
                    </Badge>
                    {payout.processedAt && (
                      <p className="mt-1 text-xs text-muted-foreground">
                        {formatDate(payout.processedAt, locale)}
                      </p>
                    )}
                  </TableCell>
                  <TableCell className="text-sm text-muted-foreground">
                    {payout.failureReason ? (
                      <span className="text-destructive">{payout.failureReason}</span>
                    ) : payout.adminNote ? (
                      payout.adminNote
                    ) : (
                      "—"
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          {data?.meta && (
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
