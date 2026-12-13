"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useLocale, useTranslations } from "next-intl";
import { Receipt, Search } from "lucide-react";
import { api } from "@/lib/api-client";
import {
  Badge,
  Button,
  Input,
  Pagination,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { LoadingState } from "@/components/shared/loading-state";
import { ErrorState } from "@/components/shared/error-state";
import { useDebounce } from "@/hooks/use-debounce";
import { formatCurrency, formatDate } from "@/lib/format";

interface TransactionRow {
  id: string;
  type: string;
  status: string;
  amountCents: number;
  currencyCode: string;
  stripePaymentIntentId: string | null;
  description: string | null;
  createdAt: string;
  user: { id: string; username: string; name: string | null; email: string } | null;
  order: {
    id: string;
    number: string;
    amountCents: number;
    product: { title: string } | null;
  } | null;
}

const TYPES = [
  undefined,
  "PURCHASE",
  "SUBSCRIPTION",
  "REFUND",
  "PAYOUT",
  "FEE",
  "ADJUSTMENT",
] as const;
const STATUSES = [undefined, "SUCCEEDED", "PENDING", "FAILED"] as const;

export default function AdminTransactionsPage() {
  const t = useTranslations("admin");
  const tCommon = useTranslations("common");
  const locale = useLocale();

  const [type, setType] = useState<string | undefined>(undefined);
  const [status, setStatus] = useState<string | undefined>(undefined);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const debounced = useDebounce(search, 300);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["admin", "transactions", page, type, status, debounced],
    queryFn: () =>
      api.getPage<TransactionRow>("/admin/transactions", {
        query: { page, pageSize: 25, type, status, userId: debounced || undefined },
      }),
  });

  const statusVariant: Record<string, "success" | "warning" | "destructive" | "secondary"> = {
    SUCCEEDED: "success",
    PENDING: "warning",
    FAILED: "destructive",
  };

  const typeVariant: Record<string, "default" | "secondary" | "outline"> = {
    PURCHASE: "default",
    SUBSCRIPTION: "secondary",
    REFUND: "outline",
    PAYOUT: "secondary",
    FEE: "outline",
    ADJUSTMENT: "outline",
  };

  return (
    <div className="space-y-6">
      <PageHeader title={t("transactions")} description={t("transactionsDesc")} />

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[220px] flex-1">
          <Search
            className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setPage(1);
            }}
            placeholder={t("searchTransactions")}
            className="ps-9"
          />
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {TYPES.map((t2) => (
          <Button
            key={t2 ?? "all-type"}
            variant={type === t2 ? "default" : "outline"}
            size="sm"
            onClick={() => {
              setType(t2);
              setPage(1);
            }}
          >
            {t2 ?? t("all")}
          </Button>
        ))}
        <span className="mx-1 h-6 w-px self-center bg-border" aria-hidden="true" />
        {STATUSES.map((s) => (
          <Button
            key={s ?? "all-status"}
            variant={status === s ? "default" : "outline"}
            size="sm"
            onClick={() => {
              setStatus(s);
              setPage(1);
            }}
          >
            {s ?? t("all")}
          </Button>
        ))}
      </div>

      {isLoading ? (
        <LoadingState />
      ) : isError ? (
        <ErrorState onRetry={() => void refetch()} />
      ) : (data?.items.length ?? 0) === 0 ? (
        <EmptyState icon={Receipt} title={t("noTransactions" as never) ?? "No transactions"} />
      ) : (
        <>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{tCommon("date" as never) ?? "Date"}</TableHead>
                <TableHead>{t("type")}</TableHead>
                <TableHead>{t("user")}</TableHead>
                <TableHead>{t("order")}</TableHead>
                <TableHead className="text-end">{t("amount")}</TableHead>
                <TableHead>{tCommon("status")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data!.items.map((tx) => (
                <TableRow key={tx.id}>
                  <TableCell className="text-sm text-muted-foreground">
                    {formatDate(tx.createdAt, locale)}
                  </TableCell>
                  <TableCell>
                    <Badge variant={typeVariant[tx.type] ?? "secondary"} className="text-[10px]">
                      {tx.type}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    {tx.user ? (
                      <div>
                        <p className="text-sm font-medium">{tx.user.name ?? tx.user.username}</p>
                        <p className="text-xs text-muted-foreground">{tx.user.email}</p>
                      </div>
                    ) : (
                      <span className="text-xs text-muted-foreground">—</span>
                    )}
                  </TableCell>
                  <TableCell>
                    {tx.order ? (
                      <div>
                        <p className="font-mono text-xs">{tx.order.number}</p>
                        <p className="truncate text-xs text-muted-foreground">
                          {tx.order.product?.title ?? "—"}
                        </p>
                      </div>
                    ) : (
                      <span className="text-xs text-muted-foreground">—</span>
                    )}
                  </TableCell>
                  <TableCell className="text-end font-semibold tabular-nums">
                    {formatCurrency(tx.amountCents, tx.currencyCode, locale)}
                  </TableCell>
                  <TableCell>
                    <Badge variant={statusVariant[tx.status] ?? "secondary"}>{tx.status}</Badge>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          {data!.meta.totalPages > 1 && (
            <Pagination
              page={data!.meta.page}
              totalPages={data!.meta.totalPages}
              onPageChange={setPage}
            />
          )}
        </>
      )}
    </div>
  );
}
