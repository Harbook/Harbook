"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocale, useTranslations } from "next-intl";
import { Flag, Search } from "lucide-react";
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
import { EmptyState } from "@/components/shared/empty-state";
import { LoadingState } from "@/components/shared/loading-state";
import { ErrorState } from "@/components/shared/error-state";
import { useDebounce } from "@/hooks/use-debounce";
import { useToast } from "@/hooks/use-toast";
import { formatDate } from "@/lib/format";

interface Report {
  id: string;
  reason: string;
  details: string | null;
  status: string;
  resolution: string | null;
  targetType: string;
  targetId: string;
  createdAt: string;
  reporter: { id: string; username: string; name: string | null; avatarUrl: string | null };
  resolvedBy: { id: string; username: string; name: string | null } | null;
}

const STATUSES = [undefined, "OPEN", "IN_REVIEW", "RESOLVED", "DISMISSED"] as const;

export default function AdminReportsPage() {
  const t = useTranslations("admin");
  const tRoot = useTranslations();
  const locale = useLocale();
  const toast = useToast();
  const queryClient = useQueryClient();

  const [status, setStatus] = useState<string | undefined>("OPEN");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [resolveTarget, setResolveTarget] = useState<{
    report: Report;
    action: "RESOLVED" | "DISMISSED" | "IN_REVIEW";
  } | null>(null);
  const [resolution, setResolution] = useState("");
  const debouncedSearch = useDebounce(search, 300);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["admin", "reports", page, status, debouncedSearch],
    queryFn: () =>
      api.getPage<Report>("/admin/reports", {
        query: {
          page,
          pageSize: 20,
          status,
          targetType: debouncedSearch || undefined,
        },
      }),
  });

  const mutation = useMutation({
    mutationFn: () =>
      api.patch(`/admin/reports/${resolveTarget!.report.id}`, {
        status: resolveTarget!.action,
        resolution: resolution.trim() || undefined,
      }),
    onSuccess: () => {
      toast.success(tRoot("common.saved"));
      setResolveTarget(null);
      setResolution("");
      void queryClient.invalidateQueries({ queryKey: ["admin", "reports"] });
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
    OPEN: "warning",
    IN_REVIEW: "secondary",
    RESOLVED: "success",
    DISMISSED: "destructive",
  };

  return (
    <div className="space-y-6">
      <PageHeader title={t("reports")} description={t("reportsDesc")} />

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
            placeholder={t("searchReportsPlaceholder")}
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
          icon={Flag}
          title={t("noReports")}
          description={t("noReportsDesc" as never) ?? "All clear."}
        />
      ) : (
        <>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("reporter")}</TableHead>
                <TableHead>{t("target")}</TableHead>
                <TableHead>{t("reason")}</TableHead>
                <TableHead>{tRoot("common.status")}</TableHead>
                <TableHead className="text-end">{tRoot("common.actions")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {(data?.items ?? []).map((report) => (
                <TableRow key={report.id}>
                  <TableCell>
                    <div className="flex items-center gap-2">
                      <Avatar
                        src={report.reporter.avatarUrl}
                        name={report.reporter.name ?? report.reporter.username}
                        size="sm"
                      />
                      <div>
                        <p className="text-sm font-medium">
                          {report.reporter.name ?? report.reporter.username}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {formatDate(report.createdAt, locale)}
                        </p>
                      </div>
                    </div>
                  </TableCell>
                  <TableCell>
                    <Badge variant="secondary">{report.targetType}</Badge>
                    <p className="mt-1 text-xs text-muted-foreground font-mono">
                      {report.targetId.slice(0, 8)}
                    </p>
                  </TableCell>
                  <TableCell>
                    <p className="text-sm font-medium">{report.reason}</p>
                    {report.details && (
                      <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">
                        {report.details}
                      </p>
                    )}
                  </TableCell>
                  <TableCell>
                    <Badge variant={statusVariant[report.status] ?? "secondary"}>
                      {report.status}
                    </Badge>
                    {report.resolution && (
                      <p className="mt-1 text-xs text-muted-foreground">{report.resolution}</p>
                    )}
                  </TableCell>
                  <TableCell className="text-end">
                    {report.status === "OPEN" || report.status === "IN_REVIEW" ? (
                      <div className="flex justify-end gap-2">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() =>
                            setResolveTarget({ report, action: "IN_REVIEW" })
                          }
                        >
                          {t("markInReview")}
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() =>
                            setResolveTarget({ report, action: "DISMISSED" })
                          }
                        >
                          {t("dismiss")}
                        </Button>
                        <Button
                          size="sm"
                          onClick={() => setResolveTarget({ report, action: "RESOLVED" })}
                        >
                          {t("resolve")}
                        </Button>
                      </div>
                    ) : (
                      <span className="text-xs text-muted-foreground">
                        {report.resolvedBy?.username ?? "—"}
                      </span>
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

      <Dialog
        open={resolveTarget !== null}
        onOpenChange={(open) => !open && setResolveTarget(null)}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>
              {resolveTarget?.action === "RESOLVED"
                ? t("resolve")
                : resolveTarget?.action === "DISMISSED"
                  ? t("dismiss")
                  : t("markInReview")}
            </DialogTitle>
          </DialogHeader>
          <Textarea
            label={t("resolution")}
            hint={t("resolutionPlaceholder" as never)}
            rows={3}
            value={resolution}
            onChange={(event) => setResolution(event.target.value)}
            placeholder={resolveTarget?.report.reason}
          />
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setResolveTarget(null)}
              disabled={mutation.isPending}
            >
              {tRoot("common.cancel")}
            </Button>
            <Button
              variant={resolveTarget?.action === "DISMISSED" ? "destructive" : "default"}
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