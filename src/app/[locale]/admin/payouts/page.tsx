"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocale, useTranslations } from "next-intl";
import { api } from "@/lib/api-client";
import {
  Avatar,
  Badge,
  Button,
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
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
import { formatCurrency, formatDate } from "@/lib/format";

interface PayoutRow {
  id: string;
  amountCents: number;
  currencyCode: string;
  status: string;
  requestedAt: string;
  processedAt: string | null;
  failureReason: string | null;
  adminNote: string | null;
  user: { id: string; username: string; name: string | null; avatarUrl: string | null };
}

// Labels that aren't in the "admin" namespace. Kept as plain object (not a
// function) — call sites use property access, not invocation.
const tCommon = { status: "Status", actions: "Actions", cancel: "Cancel" };

export default function AdminPayoutsPage() {
  const t = useTranslations("admin");
  const locale = useLocale();
  const queryClient = useQueryClient();

  const [status, setStatus] = useState<string | undefined>("REQUESTED");
  const [page, setPage] = useState(1);
  const [actionTarget, setActionTarget] = useState<{
    id: string;
    kind: "approve" | "reject";
  } | null>(null);
  const [note, setNote] = useState("");

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["admin", "payouts", page, status],
    queryFn: () =>
      api.getPage<PayoutRow>("/admin/payouts", {
        query: { page, pageSize: 20, status },
      }),
  });

  const submit = async () => {
    if (!actionTarget) return;
    await api.post(`/admin/payouts/${actionTarget.id}/${actionTarget.kind}`, {
      adminNote: note.trim() || null,
    });
    setActionTarget(null);
    setNote("");
    await queryClient.invalidateQueries({ queryKey: ["admin", "payouts"] });
  };

  const statusColor: Record<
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
      <PageHeader title={t("payouts")} description={t("payoutsDesc")} />

      <div className="flex flex-wrap items-center gap-2">
        {[undefined, "REQUESTED", "APPROVED", "PAID", "REJECTED", "FAILED"].map((s) => (
          <Button
            key={s ?? "all"}
            variant={status === s ? "default" : "outline"}
            size="sm"
            onClick={() => {
              setStatus(s);
              setPage(1);
            }}
          >
            {s ?? t("all") ?? "All"}
          </Button>
        ))}
      </div>

      {isLoading ? (
        <LoadingState />
      ) : isError ? (
        <ErrorState onRetry={() => void refetch()} />
      ) : (
        <>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("seller")}</TableHead>
                <TableHead>{t("amount")}</TableHead>
                <TableHead>{tCommon.status}</TableHead>
                <TableHead>{t("requestedAt")}</TableHead>
                <TableHead className="text-end">{tCommon.actions}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {(data?.items ?? []).map((payout) => (
                <TableRow key={payout.id}>
                  <TableCell>
                    <div className="flex items-center gap-2">
                      <Avatar
                        src={payout.user.avatarUrl}
                        name={payout.user.name ?? payout.user.username}
                        size="sm"
                      />
                      <div>
                        <p className="font-medium">{payout.user.name ?? payout.user.username}</p>
                        <p className="text-xs text-muted-foreground">@{payout.user.username}</p>
                      </div>
                    </div>
                  </TableCell>
                  <TableCell className="tabular-nums">
                    {formatCurrency(payout.amountCents, payout.currencyCode, locale)}
                  </TableCell>
                  <TableCell>
                    <Badge variant={statusColor[payout.status] ?? "secondary"}>
                      {payout.status}
                    </Badge>
                    {payout.failureReason && (
                      <p className="mt-1 text-xs text-destructive">{payout.failureReason}</p>
                    )}
                  </TableCell>
                  <TableCell className="text-sm text-muted-foreground">
                    {formatDate(payout.requestedAt, locale)}
                  </TableCell>
                  <TableCell className="text-end">
                    {payout.status === "REQUESTED" && (
                      <div className="flex justify-end gap-2">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => setActionTarget({ id: payout.id, kind: "reject" })}
                        >
                          {t("reject")}
                        </Button>
                        <Button
                          size="sm"
                          onClick={() => setActionTarget({ id: payout.id, kind: "approve" })}
                        >
                          {t("approve")}
                        </Button>
                      </div>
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

      <Dialog open={actionTarget !== null} onOpenChange={(open) => !open && setActionTarget(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>
              {actionTarget?.kind === "approve" ? t("approvePayout") : t("rejectPayout")}
            </DialogTitle>
          </DialogHeader>
          <Textarea
            label={t("adminNote")}
            rows={3}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder={
              actionTarget?.kind === "approve" ? t("approveNoteHint") : t("rejectNoteHint")
            }
          />
          <DialogFooter>
            <Button variant="outline" onClick={() => setActionTarget(null)}>
              {tCommon.cancel}
            </Button>
            <Button
              variant={actionTarget?.kind === "reject" ? "destructive" : "default"}
              onClick={submit}
            >
              {actionTarget?.kind === "approve" ? t("approve") : t("reject")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
