"use client";

import { useLocale, useTranslations } from "next-intl";
import { AlertTriangle, CheckCircle2, CircleSlash, Rocket, XCircle } from "lucide-react";
import { ApiClientError } from "@/lib/api-client";
import { useToast } from "@/hooks/use-toast";
import { formatDate } from "@/lib/format";
import { LoadingState } from "@/components/shared/loading-state";
import { ErrorState } from "@/components/shared/error-state";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import {
  useApprovePublication,
  useReadiness,
  useRevokeApproval,
} from "@/hooks/use-collaboration-attribution";

export interface ReadinessPanelProps {
  workspaceId: string;
}

export function ReadinessPanel({ workspaceId }: ReadinessPanelProps) {
  const t = useTranslations("collaboration.readiness");
  const tRoot = useTranslations();
  const locale = useLocale();
  const toast = useToast();

  const readiness = useReadiness(workspaceId);
  const approve = useApprovePublication(workspaceId);
  const revoke = useRevokeApproval(workspaceId);

  const onError = (error: unknown) =>
    toast.error(
      tRoot("errors.generic"),
      error instanceof ApiClientError ? error.message : undefined,
    );

  if (readiness.isLoading) return <LoadingState />;
  if (readiness.isError || !readiness.data) {
    return <ErrorState onRetry={() => void readiness.refetch()} />;
  }
  const report = readiness.data;

  return (
    <div className="space-y-4">
      <Card className="ink-card grain overflow-hidden">
        <div className="h-1.5 bg-gradient-to-r from-[hsl(var(--ink))] via-[hsl(var(--amber))] to-[hsl(var(--teal))]" />
        <CardContent className="space-y-3 p-6">
          <div className="flex flex-wrap items-center gap-2">
            <Rocket className="teal-text h-4 w-4" aria-hidden="true" />
            <h2 className="text-sm font-semibold">{t("title")}</h2>
            <Badge variant={report.ready ? "success" : "warning"}>
              {report.ready ? t("ready") : t("notReady")}
            </Badge>
          </div>
          <p className="text-xs leading-6 text-muted-foreground">{t("hint")}</p>

          {report.approvedAt && (
            <p className="teal-text text-xs">
              {t("approvedBy", {
                name: report.approvedBy?.name ?? report.approvedBy?.username ?? "—",
                date: formatDate(report.approvedAt, locale),
              })}
            </p>
          )}
          {report.approvalStale && (
            <p className="flex items-start gap-2 rounded-lg border border-[hsl(var(--amber)/0.5)] bg-[hsl(var(--amber)/0.08)] p-3 text-xs">
              <AlertTriangle
                className="amber-text mt-0.5 h-3.5 w-3.5 shrink-0"
                aria-hidden="true"
              />
              {t("staleApproval")}
            </p>
          )}

          {report.isOwner && report.approvalRequired && (
            <div className="flex flex-wrap gap-2 border-t pt-3">
              {!report.approvedAt ? (
                <Button
                  size="sm"
                  onClick={() =>
                    approve.mutate(undefined, {
                      onSuccess: () => toast.success(t("approved")),
                      onError,
                    })
                  }
                  loading={approve.isPending}
                  disabled={!report.ready}
                >
                  <CheckCircle2 className="me-1.5 h-3.5 w-3.5" aria-hidden="true" />
                  {t("approve")}
                </Button>
              ) : (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    revoke.mutate(undefined, {
                      onSuccess: () => toast.success(t("revoked")),
                      onError,
                    })
                  }
                  loading={revoke.isPending}
                >
                  <CircleSlash className="me-1.5 h-3.5 w-3.5" aria-hidden="true" />
                  {t("revoke")}
                </Button>
              )}
              {!report.ready && <span className="amber-text text-xs">{t("fixFirst")}</span>}
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardContent className="space-y-2 p-5">
          {report.checks.map((check) => {
            const Icon =
              check.status === "pass"
                ? CheckCircle2
                : check.status === "warn"
                  ? AlertTriangle
                  : XCircle;
            const tone =
              check.status === "pass"
                ? "teal-text"
                : check.status === "warn"
                  ? "amber-text"
                  : "text-destructive";
            return (
              <div
                key={check.key}
                className="flex flex-wrap items-center gap-2 rounded-lg border p-3"
              >
                <Icon className={`h-4 w-4 shrink-0 ${tone}`} aria-hidden="true" />
                <span className="min-w-0 flex-1 text-xs font-medium">
                  {t(`check.${check.key}`)}
                </span>
                {check.count > 0 && (
                  <Badge variant="outline" className="text-[10px] tabular-nums">
                    {check.count}
                  </Badge>
                )}
                <Badge variant={check.blocking ? "secondary" : "outline"} className="text-[10px]">
                  {check.blocking ? t("blocking") : t("advisory")}
                </Badge>
              </div>
            );
          })}
        </CardContent>
      </Card>
    </div>
  );
}
