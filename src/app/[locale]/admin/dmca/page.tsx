"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocale, useTranslations } from "next-intl";
import { Scale, Search } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { api, ApiClientError } from "@/lib/api-client";
import {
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
import { EmptyState } from "@/components/shared/empty-state";
import { LoadingState } from "@/components/shared/loading-state";
import { ErrorState } from "@/components/shared/error-state";
import { useToast } from "@/hooks/use-toast";
import { useDebounce } from "@/hooks/use-debounce";
import { formatDate } from "@/lib/format";

interface DmcaCase {
  id: string;
  claimantName: string;
  claimantEmail: string;
  originalWorkUrl: string;
  targetType: string;
  targetId: string;
  description: string;
  status: string;
  adminNotes: string | null;
  createdAt: string;
  resolvedAt: string | null;
}

const STATUSES = [
  undefined,
  "RECEIVED",
  "UNDER_REVIEW",
  "COUNTER_NOTICE",
  "RESOLVED",
  "REJECTED",
] as const;

export default function AdminDmcaPage() {
  const t = useTranslations("admin");
  const tRoot = useTranslations();
  const locale = useLocale();
  const toast = useToast();
  const queryClient = useQueryClient();

  const [status, setStatus] = useState<string | undefined>(undefined);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [target, setTarget] = useState<{
    caseItem: DmcaCase;
    action: "RESOLVED" | "REJECTED" | "COUNTER_NOTICE";
  } | null>(null);
  const [notes, setNotes] = useState("");
  const [takeDown, setTakeDown] = useState(false);
  const debouncedSearch = useDebounce(search, 300);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["admin", "dmca", page, status, debouncedSearch],
    queryFn: () =>
      api.getPage<DmcaCase>("/admin/dmca", {
        query: {
          page,
          pageSize: 20,
          status,
          q: debouncedSearch || undefined,
        },
      }),
  });

  const mutation = useMutation({
    mutationFn: () =>
      api.patch(`/admin/dmca/${target!.caseItem.id}`, {
        status: target!.action,
        adminNotes: notes.trim() || undefined,
        takeDown: target!.action === "RESOLVED" ? takeDown : undefined,
      }),
    onSuccess: () => {
      toast.success(t("caseResolved"));
      setTarget(null);
      setNotes("");
      setTakeDown(false);
      void queryClient.invalidateQueries({ queryKey: ["admin", "dmca"] });
    },
    onError: (error) => {
      toast.error(
        tRoot("errors.generic"),
        error instanceof ApiClientError ? error.message : undefined,
      );
    },
  });

  const statusVariant: Record<
    string,
    "default" | "secondary" | "warning" | "success" | "destructive"
  > = {
    RECEIVED: "warning",
    UNDER_REVIEW: "secondary",
    COUNTER_NOTICE: "secondary",
    RESOLVED: "success",
    REJECTED: "destructive",
  };

  return (
    <div className="space-y-6">
      <PageHeader title={t("dmca")} description={t("dmcaDesc")} />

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
            placeholder={t("searchDmcaPlaceholder")}
            className="ps-9"
          />
        </div>
        {STATUSES.map((s) => (
          <Button
            key={s ?? "all"}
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
        <EmptyState
          icon={Scale}
          title={t("noDmca")}
          description={t("noDmcaDesc" as never) ?? "No open DMCA cases."}
        />
      ) : (
        <>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("claimant")}</TableHead>
                <TableHead>{t("target")}</TableHead>
                <TableHead>{t("details")}</TableHead>
                <TableHead>{tRoot("common.status")}</TableHead>
                <TableHead className="text-end">{tRoot("common.actions")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {(data?.items ?? []).map((caseItem) => (
                <TableRow key={caseItem.id}>
                  <TableCell>
                    <p className="text-sm font-medium">{caseItem.claimantName}</p>
                    <p className="text-xs text-muted-foreground">{caseItem.claimantEmail}</p>
                    <p className="text-xs text-muted-foreground">
                      {formatDate(caseItem.createdAt, locale)}
                    </p>
                  </TableCell>
                  <TableCell>
                    <Badge variant="secondary">{caseItem.targetType}</Badge>
                    <p className="mt-1 text-xs text-muted-foreground font-mono">
                      {caseItem.targetId.slice(0, 8)}
                    </p>
                    <a
                      href={caseItem.originalWorkUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-1 block max-w-[180px] truncate text-xs text-primary hover:underline"
                    >
                      {t("originalUrl")}
                    </a>
                  </TableCell>
                  <TableCell className="max-w-xs">
                    <p className="line-clamp-2 text-sm">{caseItem.description}</p>
                    {caseItem.adminNotes && (
                      <p className="mt-1 line-clamp-1 text-xs italic text-muted-foreground">
                        {caseItem.adminNotes}
                      </p>
                    )}
                  </TableCell>
                  <TableCell>
                    <Badge variant={statusVariant[caseItem.status] ?? "secondary"}>
                      {caseItem.status}
                    </Badge>
                    {caseItem.resolvedAt && (
                      <p className="mt-1 text-[11px] text-muted-foreground">
                        {formatDate(caseItem.resolvedAt, locale)}
                      </p>
                    )}
                  </TableCell>
                  <TableCell className="text-end">
                    {caseItem.status === "RECEIVED" || caseItem.status === "UNDER_REVIEW" ? (
                      <div className="flex justify-end gap-2">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => setTarget({ caseItem, action: "COUNTER_NOTICE" })}
                        >
                          {t("counterNotice")}
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => setTarget({ caseItem, action: "REJECTED" })}
                        >
                          {t("dismiss")}
                        </Button>
                        <Button
                          size="sm"
                          variant="destructive"
                          onClick={() => setTarget({ caseItem, action: "RESOLVED" })}
                        >
                          {t("takedown")}
                        </Button>
                      </div>
                    ) : (
                      <Link
                        href={`/admin/dmca/${caseItem.id}`}
                        className="inline-flex h-8 items-center rounded-md border px-3 text-xs font-medium hover:bg-accent"
                      >
                        {t("view")}
                      </Link>
                    )}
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

      <Dialog open={target !== null} onOpenChange={(open) => !open && setTarget(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>
              {target?.action === "RESOLVED"
                ? `${t("resolve")} — ${t("takedown")}`
                : target?.action === "COUNTER_NOTICE"
                  ? t("counterNotice")
                  : t("dismiss")}
            </DialogTitle>
          </DialogHeader>

          {target?.action === "RESOLVED" && (
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={takeDown}
                onChange={(event) => setTakeDown(event.target.checked)}
                className="h-4 w-4"
              />
              {t("takedown")} ({target.caseItem.targetType})
            </label>
          )}

          <Textarea
            label={t("adminNote")}
            hint={
              target?.action === "COUNTER_NOTICE"
                ? t("counterNoticeHint" as never) ?? "Paste the counter-notice text received from the uploader."
                : t("removeReasonHint")
            }
            rows={3}
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
          />

          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setTarget(null)}
              disabled={mutation.isPending}
            >
              {tRoot("common.cancel")}
            </Button>
            <Button
              variant={
                target?.action === "RESOLVED"
                  ? "destructive"
                  : target?.action === "REJECTED"
                    ? "destructive"
                    : "default"
              }
              onClick={() => mutation.mutate()}
              loading={mutation.isPending}
            >
              {tRoot("common.confirm")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}