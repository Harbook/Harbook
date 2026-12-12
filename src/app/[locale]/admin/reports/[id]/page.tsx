"use client";

import { useParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocale, useTranslations } from "next-intl";
import { ChevronLeft, Flag, ShieldCheck, UserX } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { api, ApiClientError } from "@/lib/api-client";
import { Avatar, Badge, Button, Card, CardContent, Textarea } from "@/components/ui";
import { PageHeader } from "@/components/shared/page-header";
import { ErrorState } from "@/components/shared/error-state";
import { LoadingState } from "@/components/shared/loading-state";
import { useToast } from "@/hooks/use-toast";
import { formatDate } from "@/lib/format";
import { useState } from "react";

interface ReportDetail {
  id: string;
  reason: string;
  details: string | null;
  status: string;
  resolution: string | null;
  targetType: string;
  targetId: string;
  createdAt: string;
  updatedAt: string;
  reporter: {
    id: string;
    username: string;
    name: string | null;
    avatarUrl: string | null;
    email: string;
  };
  resolvedBy: { id: string; username: string; name: string | null } | null;
}

interface ReportTarget {
  id: string;
  username?: string;
  name?: string | null;
  avatarUrl?: string | null;
  title?: string;
  body?: string;
  contentText?: string;
  status?: string;
}

export default function AdminReportDetailPage() {
  const { id } = useParams<{ id: string }>();
  const t = useTranslations("admin");
  //   const tCommon = useTranslations("common");
  const tErrors = useTranslations("errors");
  const locale = useLocale();
  const toast = useToast();
  const queryClient = useQueryClient();

  const [resolution, setResolution] = useState("");

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["admin", "reports", id],
    queryFn: () =>
      api.get<{ report: ReportDetail; target: ReportTarget | null }>(`/admin/reports/${id}`),
  });

  const resolve = useMutation({
    mutationFn: (status: "RESOLVED" | "DISMISSED" | "IN_REVIEW") =>
      api.patch(`/admin/reports/${id}`, { status, resolution: resolution.trim() || undefined }),
    onSuccess: () => {
      toast.success(t("reportResolved"));
      void queryClient.invalidateQueries({ queryKey: ["admin", "reports"] });
      setResolution("");
    },
    onError: (error) =>
      toast.error(tErrors("generic"), error instanceof ApiClientError ? error.message : undefined),
  });

  if (isLoading) return <LoadingState />;
  if (isError || !data) return <ErrorState onRetry={() => void refetch()} />;

  const { report, target } = data;
  const statusVariant =
    report.status === "OPEN"
      ? "warning"
      : report.status === "IN_REVIEW"
        ? "secondary"
        : report.status === "RESOLVED"
          ? "success"
          : "destructive";

  return (
    <div className="mx-auto max-w-4xl space-y-6 px-4 py-10 sm:px-6">
      <Link
        href="/admin/reports"
        className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ChevronLeft className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
        {t("reports")}
      </Link>

      <PageHeader title={t("reportDetail")} description={report.reason} />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="space-y-5">
          <Card>
            <CardContent className="space-y-4 p-6">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-[hsl(var(--vermillion)/0.12)]">
                    <Flag className="vermillion-text h-5 w-5" aria-hidden="true" />
                  </span>
                  <div>
                    <p className="font-semibold">{report.reason}</p>
                    <p className="text-xs text-muted-foreground">
                      {t("reporter")}: {report.reporter.name ?? report.reporter.username}
                    </p>
                  </div>
                </div>
                <Badge
                  variant={statusVariant as "success" | "warning" | "destructive" | "secondary"}
                >
                  {report.status}
                </Badge>
              </div>

              {report.details && (
                <div className="rounded-lg border bg-muted/30 p-4 text-sm leading-7">
                  {report.details}
                </div>
              )}

              <div className="flex flex-wrap gap-3 text-xs text-muted-foreground">
                <span>{formatDate(report.createdAt, locale)}</span>
                <span>·</span>
                <span>
                  {report.targetType} · {report.targetId.slice(0, 12)}
                </span>
                {report.resolvedBy && (
                  <>
                    <span>·</span>
                    <span>
                      {t("resolvedBy")} {report.resolvedBy.name ?? report.resolvedBy.username}
                    </span>
                  </>
                )}
              </div>
            </CardContent>
          </Card>

          {target && (
            <Card>
              <CardContent className="space-y-3 p-6">
                <h3 className="text-sm font-semibold">{t("reportedContent")}</h3>
                <div className="flex items-start gap-3 rounded-lg border bg-muted/30 p-4">
                  {target.avatarUrl && (
                    <Avatar
                      src={target.avatarUrl}
                      name={target.name ?? target.username ?? "?"}
                      size="md"
                    />
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">
                      {target.title ?? target.name ?? target.username ?? report.targetId}
                    </p>
                    {(target.body ?? target.contentText) && (
                      <p className="mt-1 line-clamp-3 text-sm text-muted-foreground">
                        {target.body ?? target.contentText}
                      </p>
                    )}
                  </div>
                </div>
              </CardContent>
            </Card>
          )}

          {report.status === "OPEN" || report.status === "IN_REVIEW" ? (
            <Card>
              <CardContent className="space-y-3 p-6">
                <h3 className="text-sm font-semibold">{t("resolution")}</h3>
                <Textarea
                  label={t("resolutionNotes")}
                  rows={3}
                  value={resolution}
                  onChange={(event) => setResolution(event.target.value)}
                  placeholder={t("resolutionPlaceholder")}
                />
                <div className="flex flex-wrap gap-2">
                  <Button onClick={() => resolve.mutate("RESOLVED")} loading={resolve.isPending}>
                    <ShieldCheck className="me-1.5 h-4 w-4" aria-hidden="true" />
                    {t("resolve")}
                  </Button>
                  <Button
                    variant="outline"
                    onClick={() => resolve.mutate("DISMISSED")}
                    loading={resolve.isPending}
                  >
                    {t("dismiss")}
                  </Button>
                  <Button
                    variant="outline"
                    onClick={() => resolve.mutate("IN_REVIEW")}
                    loading={resolve.isPending}
                  >
                    {t("markInReview")}
                  </Button>
                </div>
              </CardContent>
            </Card>
          ) : report.resolution ? (
            <Card className="border-[hsl(var(--teal)/0.4)]">
              <CardContent className="space-y-2 p-6">
                <h3 className="text-sm font-semibold">{t("resolution")}</h3>
                <p className="text-sm leading-7 text-muted-foreground">{report.resolution}</p>
              </CardContent>
            </Card>
          ) : null}
        </div>

        <aside className="space-y-4 lg:sticky lg:top-24 lg:self-start">
          <Card>
            <CardContent className="space-y-4 p-5">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                {t("reporter")}
              </h3>
              <div className="flex items-center gap-3">
                <Avatar
                  src={report.reporter.avatarUrl}
                  name={report.reporter.name ?? report.reporter.username}
                  size="md"
                />
                <div className="min-w-0">
                  <p className="truncate font-medium">
                    {report.reporter.name ?? report.reporter.username}
                  </p>
                  <p className="truncate text-xs text-muted-foreground">{report.reporter.email}</p>
                </div>
              </div>
            </CardContent>
          </Card>

          {target && report.targetType === "USER" && (
            <Card className="border-[hsl(var(--amber)/0.4)]">
              <CardContent className="space-y-3 p-5">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  {t("quickActions")}
                </h3>
                <Button variant="destructive" size="sm" className="w-full">
                  <UserX className="me-1.5 h-4 w-4" aria-hidden="true" />
                  {t("suspend")}
                </Button>
                <p className="text-[11px] text-muted-foreground">{t("suspendHint")}</p>
              </CardContent>
            </Card>
          )}
        </aside>
      </div>
    </div>
  );
}
