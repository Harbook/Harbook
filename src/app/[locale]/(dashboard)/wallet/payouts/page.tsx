"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useLocale, useTranslations } from "next-intl";
import { Landmark, ShieldAlert } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { api } from "@/lib/api-client";
import {
  Badge,
  Pagination,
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
import { Card, CardContent } from "@/components/ui/card";
import { formatCurrency, formatDate } from "@/lib/format";

interface PayoutRow {
  id: string;
  amountCents: number;
  currencyCode: string;
  status: string;
  failureReason: string | null;
  adminNote: string | null;
  requestedAt: string;
  processedAt: string | null;
}

interface ProviderInfo {
  key: string;
  name: string;
  logoUrl: string | null;
  mode: string;
  isReady: boolean;
}

interface ConnectStatus {
  connected: boolean;
  status: string;
  payoutsEnabled: boolean;
  provider: ProviderInfo | null;
}

const STATUS_VARIANT: Record<
  string,
  "default" | "secondary" | "warning" | "success" | "destructive"
> = {
  REQUESTED: "warning",
  APPROVED: "default",
  PROCESSING: "secondary",
  PAID: "success",
  REJECTED: "destructive",
  FAILED: "destructive",
  CANCELED: "secondary",
};

export default function WalletPayoutsPage() {
  const t = useTranslations("wallet");
  const locale = useLocale();
  const [page, setPage] = useState(1);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["wallet", "payouts", page],
    queryFn: () =>
      api.getPage<PayoutRow>("/wallet/payouts", { query: { page, pageSize: 20, mine: "true" } }),
  });

  // Shares the cache key with the connect page, so no extra round trip.
  const connect = useQuery({
    queryKey: ["wallet", "connect"],
    queryFn: () =>
      api.get<{ connect: ConnectStatus }>("/wallet/connect/status").then((d) => d.connect),
    staleTime: 60_000,
  });

  const items = data?.items ?? [];
  const meta = data?.meta;
  const provider = connect.data?.provider ?? null;
  const ready = connect.data?.connected === true && connect.data?.payoutsEnabled === true;

  return (
    <div className="space-y-6">
      <PageHeader
        title={t("payouts")}
        description={t("payoutsDesc")}
        actions={
          <Link
            href="/wallet"
            className="inline-flex h-10 items-center rounded-lg border px-4 text-sm font-semibold hover:bg-accent"
          >
            {t("wallet")}
          </Link>
        }
      />

      {provider ? (
        <Card>
          <CardContent className="flex flex-wrap items-center gap-3 p-4">
            {provider.logoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={provider.logoUrl} alt="" className="h-8 w-8 rounded object-contain" />
            ) : (
              <span className="flex h-8 w-8 items-center justify-center rounded bg-secondary">
                <Landmark className="h-4 w-4" aria-hidden="true" />
              </span>
            )}
            <div className="min-w-0 flex-1">
              <p className="text-xs text-muted-foreground">{t("payoutProvider")}</p>
              <p className="truncate text-sm font-semibold">{provider.name}</p>
            </div>
            <Badge variant={provider.mode === "LIVE" ? "success" : "warning"}>
              {provider.mode}
            </Badge>
            <Badge variant={ready ? "success" : "warning"}>
              {ready ? t("connect.ready") : t("connect.notReady")}
            </Badge>
          </CardContent>
        </Card>
      ) : null}

      {!ready && (
        <div className="flex flex-wrap items-center gap-3 rounded-lg border border-[hsl(var(--amber)/0.4)] bg-[hsl(var(--amber)/0.08)] p-4 text-sm">
          <ShieldAlert className="amber-text h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="min-w-0 flex-1">{t("connectToGetPaid")}</span>
          <Link
            href="/wallet/connect"
            className="inline-flex h-9 items-center rounded-lg bg-primary px-4 text-xs font-semibold text-primary-foreground"
          >
            {t("connect.title")}
          </Link>
        </div>
      )}

      {isLoading ? (
        <LoadingState />
      ) : isError ? (
        <ErrorState onRetry={() => void refetch()} />
      ) : items.length === 0 ? (
        <EmptyState icon={Landmark} title={t("noPayouts")} description={t("payoutsDesc")} />
      ) : (
        <>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("date")}</TableHead>
                <TableHead>{t("amount")}</TableHead>
                <TableHead>{t("status")}</TableHead>
                <TableHead>{t("notes")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((payout) => (
                <TableRow key={payout.id}>
                  <TableCell className="text-sm text-muted-foreground">
                    {formatDate(payout.requestedAt, locale)}
                  </TableCell>
                  <TableCell className="tabular-nums">
                    {formatCurrency(payout.amountCents, payout.currencyCode, locale)}
                  </TableCell>
                  <TableCell>
                    <Badge variant={STATUS_VARIANT[payout.status] ?? "secondary"}>
                      {t(`statuss.${payout.status}`)}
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
                    ) : (
                      (payout.adminNote ?? "—")
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>

          {meta && meta.totalPages > 1 && (
            <Pagination page={meta.page} totalPages={meta.totalPages} onPageChange={setPage} />
          )}
        </>
      )}
    </div>
  );
}
