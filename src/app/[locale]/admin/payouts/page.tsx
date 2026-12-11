"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocale, useTranslations } from "next-intl";
import { Landmark } from "lucide-react";
import { api, ApiClientError } from "@/lib/api-client";
import {
  Avatar,
  Badge,
  Button,
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Pagination,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Textarea,
} from "@/components/ui";
import { PageHeader } from "@/components/shared/page-header";
import { LoadingState } from "@/components/shared/loading-state";
import { ErrorState } from "@/components/shared/error-state";
import { EmptyState } from "@/components/shared/empty-state";
import { useToast } from "@/hooks/use-toast";
import { formatCurrency, formatDate } from "@/lib/format";

interface PayoutRow {
  id: string;
  amountCents: number;
  currencyCode: string;
  status: string;
  transferId: string | null;
  requestedAt: string;
  processedAt: string | null;
  failureReason: string | null;
  adminNote: string | null;
  connectStatus: string;
  user: { id: string; username: string; name: string | null; avatarUrl: string | null };
  provider: { key: string; name: string; logoUrl: string | null; mode: string } | null;
}

const STATUSES = [
  undefined,
  "REQUESTED",
  "APPROVED",
  "PROCESSING",
  "PAID",
  "REJECTED",
  "FAILED",
] as const;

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

type ActionKind = "approve" | "reject" | "mark-paid";

export default function AdminPayoutsPage() {
  const t = useTranslations("admin");
  const tCommon = useTranslations("common");
  const tErrors = useTranslations("errors");
  const locale = useLocale();
  const toast = useToast();
  const queryClient = useQueryClient();

  const [status, setStatus] = useState<string | undefined>("REQUESTED");
  const [page, setPage] = useState(1);
  const [target, setTarget] = useState<{ row: PayoutRow; kind: ActionKind } | null>(null);
  const [note, setNote] = useState("");
  const [transferId, setTransferId] = useState("");

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["admin", "payouts", page, status],
    queryFn: () =>
      api.getPage<PayoutRow>("/admin/payouts", { query: { page, pageSize: 20, status } }),
  });

  const action = useMutation({
    mutationFn: async () => {
      if (!target) return;
      const { row, kind } = target;
      if (kind === "mark-paid") {
        return api.post(`/admin/payouts/${row.id}/mark-paid`, {
          transferId: transferId.trim() || null,
          note: note.trim() || null,
        });
      }
      return api.post(`/admin/payouts/${row.id}/${kind}`, { adminNote: note.trim() || null });
    },
    onSuccess: () => {
      toast.success(tCommon("saved"));
      setTarget(null);
      setNote("");
      setTransferId("");
      void queryClient.invalidateQueries({ queryKey: ["admin", "payouts"] });
    },
    onError: (error) =>
      toast.error(tErrors("generic"), error instanceof ApiClientError ? error.message : undefined),
  });

  const items = data?.items ?? [];
  const meta = data?.meta;

  const openAction = (row: PayoutRow, kind: ActionKind) => {
    setTarget({ row, kind });
    setNote("");
    setTransferId("");
  };

  return (
    <div className="space-y-6">
      <PageHeader title={t("payouts")} description={t("payoutsDesc")} />

      <div className="flex flex-wrap items-center gap-2">
        {STATUSES.map((value) => (
          <Button
            key={value ?? "all"}
            variant={status === value ? "default" : "outline"}
            size="sm"
            onClick={() => {
              setStatus(value);
              setPage(1);
            }}
          >
            {value ?? t("all")}
          </Button>
        ))}
      </div>

      {isLoading ? (
        <LoadingState />
      ) : isError ? (
        <ErrorState onRetry={() => void refetch()} />
      ) : items.length === 0 ? (
        <EmptyState icon={Landmark} title={t("noPayouts")} />
      ) : (
        <>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("seller")}</TableHead>
                <TableHead>{t("amount")}</TableHead>
                <TableHead>{t("payoutProvider")}</TableHead>
                <TableHead>{tCommon("status")}</TableHead>
                <TableHead>{t("requestedAt")}</TableHead>
                <TableHead className="text-end">{tCommon("actions")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((payout) => (
                <TableRow key={payout.id}>
                  <TableCell>
                    <div className="flex items-center gap-2">
                      <Avatar
                        src={payout.user.avatarUrl}
                        name={payout.user.name ?? payout.user.username}
                        size="sm"
                      />
                      <div className="min-w-0">
                        <p className="truncate font-medium">
                          {payout.user.name ?? payout.user.username}
                        </p>
                        <p className="truncate text-xs text-muted-foreground">
                          @{payout.user.username}
                        </p>
                      </div>
                    </div>
                  </TableCell>

                  <TableCell className="tabular-nums">
                    {formatCurrency(payout.amountCents, payout.currencyCode, locale)}
                  </TableCell>

                  <TableCell>
                    {payout.provider ? (
                      <div className="flex items-center gap-2">
                        {payout.provider.logoUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={payout.provider.logoUrl}
                            alt=""
                            className="h-5 w-5 rounded object-contain"
                          />
                        ) : (
                          <Landmark className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                        )}
                        <span className="truncate text-xs">{payout.provider.name}</span>
                      </div>
                    ) : (
                      <Badge variant="warning">{t("manualSettlement")}</Badge>
                    )}
                  </TableCell>

                  <TableCell>
                    <Badge variant={STATUS_VARIANT[payout.status] ?? "secondary"}>
                      {payout.status}
                    </Badge>
                    {payout.failureReason && (
                      <p className="mt-1 max-w-[220px] text-xs text-destructive">
                        {payout.failureReason}
                      </p>
                    )}
                    {payout.transferId && (
                      <p className="mt-1 truncate font-mono text-[10px] text-muted-foreground">
                        {payout.transferId}
                      </p>
                    )}
                  </TableCell>

                  <TableCell className="text-sm text-muted-foreground">
                    {formatDate(payout.requestedAt, locale)}
                  </TableCell>

                  <TableCell className="text-end">
                    <div className="flex flex-wrap justify-end gap-2">
                      {payout.status === "REQUESTED" && (
                        <>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => openAction(payout, "reject")}
                          >
                            {t("reject")}
                          </Button>
                          <Button size="sm" onClick={() => openAction(payout, "approve")}>
                            {t("approve")}
                          </Button>
                        </>
                      )}
                      {/* Manual settlement for providers without a payout API. */}
                      {(payout.status === "APPROVED" || payout.status === "PROCESSING") && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => openAction(payout, "mark-paid")}
                        >
                          {t("markPaid")}
                        </Button>
                      )}
                    </div>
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

      <Dialog open={target !== null} onOpenChange={(open) => !open && setTarget(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>
              {target?.kind === "approve"
                ? t("approvePayout")
                : target?.kind === "reject"
                  ? t("rejectPayout")
                  : t("markPaidTitle")}
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-3">
            {target?.kind === "mark-paid" && (
              <>
                <p className="text-sm text-muted-foreground">{t("markPaidHint")}</p>
                <Input
                  label={t("transferReference")}
                  value={transferId}
                  onChange={(event) => setTransferId(event.target.value)}
                  placeholder="TR-..."
                />
              </>
            )}
            <Textarea
              label={t("adminNote")}
              rows={3}
              value={note}
              onChange={(event) => setNote(event.target.value)}
              placeholder={
                target?.kind === "approve"
                  ? t("approveNoteHint")
                  : target?.kind === "reject"
                    ? t("rejectNoteHint")
                    : undefined
              }
            />
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setTarget(null)} disabled={action.isPending}>
              {tCommon("cancel")}
            </Button>
            <Button
              variant={target?.kind === "reject" ? "destructive" : "default"}
              onClick={() => action.mutate()}
              loading={action.isPending}
            >
              {target?.kind === "approve"
                ? t("approve")
                : target?.kind === "reject"
                  ? t("reject")
                  : t("markPaid")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
