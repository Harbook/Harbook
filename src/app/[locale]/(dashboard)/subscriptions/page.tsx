"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocale, useTranslations } from "next-intl";
import { CreditCard, Sparkles } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { api, ApiClientError } from "@/lib/api-client";
// import { Badge, Button, Card, CardContent } from "@/components/ui";
import { PageHeader } from "@/components/shared/page-header";
import { ErrorState } from "@/components/shared/error-state";
import { LoadingState } from "@/components/shared/loading-state";
import { useToast } from "@/hooks/use-toast";
import { formatDate } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

interface SubscriptionRow {
  id: string;
  status: string;
  planKey: string;
  planName: string;
  interval: "MONTH" | "YEAR";
  currencyCode: string;
  currentPeriodStart: string | null;
  currentPeriodEnd: string | null;
  cancelAtPeriodEnd: boolean;
  canceledAt: string | null;
  createdAt: string;
}

export default function SubscriptionsPage() {
  const t = useTranslations("subscriptions");
  const tCommon = useTranslations("common");
  const tErrors = useTranslations("errors");
  const locale = useLocale();
  const toast = useToast();
  const queryClient = useQueryClient();

  const [cancelOpen, setCancelOpen] = useState<string | null>(null);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["subscriptions", "mine"],
    queryFn: () =>
      api.get<{ subscriptions: SubscriptionRow[]; current: SubscriptionRow | null }>(
        "/subscriptions/current",
      ),
  });

  const cancelMutation = useMutation({
    mutationFn: (subscriptionId: string) =>
      api.post(`/subscriptions/${subscriptionId}/cancel`, { immediate: false }),
    onSuccess: () => {
      toast.success(t("canceled"));
      setCancelOpen(null);
      void queryClient.invalidateQueries({ queryKey: ["subscriptions"] });
    },
    onError: (error) =>
      toast.error(tErrors("generic"), error instanceof ApiClientError ? error.message : undefined),
  });

  if (isLoading) return <LoadingState />;
  if (isError) return <ErrorState onRetry={() => void refetch()} />;

  const current = data?.current;
  const history = (data?.subscriptions ?? []).filter((s) => s.id !== current?.id);

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <PageHeader
        title={t("title")}
        description={t("subtitle")}
        actions={
          <Link
            href="/pricing"
            className="inline-flex h-10 items-center gap-2 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground"
          >
            <Sparkles className="h-4 w-4" aria-hidden="true" />
            {t("viewPlans")}
          </Link>
        }
      />

      {current ? (
        <Card className="ink-card grain overflow-hidden">
          <div className="h-1.5 bg-gradient-to-r from-[hsl(var(--ink))] via-[hsl(var(--amber))] to-[hsl(var(--teal))]" />
          <CardContent className="space-y-5 p-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <Badge variant="success" className="mb-2">
                  {current.status}
                </Badge>
                <h2 className="text-2xl font-bold tracking-tight">{current.planName}</h2>
                <p className="text-sm text-muted-foreground">{current.planKey}</p>
              </div>
              <Badge variant="outline" className="text-xs">
                {current.interval === "MONTH" ? t("monthly") : t("yearly")}
              </Badge>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-lg border bg-muted/30 p-4">
                <p className="text-xs text-muted-foreground">{t("renewsOn")}</p>
                <p className="mt-1 text-sm font-semibold tabular-nums">
                  {current.currentPeriodEnd ? formatDate(current.currentPeriodEnd, locale) : "—"}
                </p>
              </div>
              <div className="rounded-lg border bg-muted/30 p-4">
                <p className="text-xs text-muted-foreground">{t("startedOn")}</p>
                <p className="mt-1 text-sm font-semibold tabular-nums">
                  {formatDate(current.createdAt, locale)}
                </p>
              </div>
            </div>

            {current.cancelAtPeriodEnd ? (
              <div className="rounded-lg border border-[hsl(var(--amber)/0.4)] bg-[hsl(var(--amber)/0.08)] p-4 text-sm">
                <p className="font-medium text-[hsl(var(--amber))]">{t("cancelsOnNotice")}</p>
                <p className="mt-1 text-muted-foreground">
                  {t("accessContinues", {
                    date: current.currentPeriodEnd
                      ? formatDate(current.currentPeriodEnd, locale)
                      : "",
                  })}
                </p>
              </div>
            ) : (
              <div className="flex flex-wrap gap-2 border-t pt-4">
                <Button variant="outline" onClick={() => setCancelOpen(current.id)}>
                  {t("cancel")}
                </Button>
                <Link
                  href="/pricing"
                  className="inline-flex h-10 items-center rounded-lg border px-4 text-sm font-medium hover:bg-accent"
                >
                  {t("changePlan")}
                </Link>
              </div>
            )}
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardContent className="flex flex-col items-center gap-4 p-10 text-center">
            <span className="flex h-14 w-14 items-center justify-center rounded-full bg-secondary">
              <CreditCard className="h-7 w-7 text-muted-foreground" aria-hidden="true" />
            </span>
            <div className="space-y-1">
              <h3 className="text-lg font-semibold">{t("noActive")}</h3>
              <p className="text-sm text-muted-foreground">{t("noActiveDesc")}</p>
            </div>
            <Link
              href="/pricing"
              className="inline-flex h-11 items-center gap-2 rounded-lg bg-primary px-6 text-sm font-semibold text-primary-foreground"
            >
              <Sparkles className="h-4 w-4" aria-hidden="true" />
              {t("viewPlans")}
            </Link>
          </CardContent>
        </Card>
      )}

      {history.length > 0 && (
        <Card>
          <CardContent className="p-0">
            <div className="border-b px-6 py-4">
              <h3 className="text-sm font-semibold">{t("history")}</h3>
            </div>
            <ul className="divide-y">
              {history.map((sub) => (
                <li
                  key={sub.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-6 py-4"
                >
                  <div>
                    <p className="font-medium">{sub.planName}</p>
                    <p className="text-xs text-muted-foreground">
                      {formatDate(sub.createdAt, locale)} ·{" "}
                      {sub.interval === "MONTH" ? t("monthly") : t("yearly")}
                    </p>
                  </div>
                  <Badge
                    variant={
                      sub.status === "ACTIVE"
                        ? "success"
                        : sub.status === "CANCELED"
                          ? "destructive"
                          : "secondary"
                    }
                  >
                    {sub.status}
                  </Badge>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}

      {cancelOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <Card className="w-full max-w-md">
            <CardContent className="space-y-4 p-6">
              <h3 className="text-lg font-semibold">{t("cancelTitle")}</h3>
              <p className="text-sm text-muted-foreground">{t("cancelBody")}</p>
              <div className="flex justify-end gap-2">
                <Button variant="outline" onClick={() => setCancelOpen(null)}>
                  {tCommon("cancel")}
                </Button>
                <Button
                  variant="destructive"
                  onClick={() => cancelMutation.mutate(cancelOpen)}
                  loading={cancelMutation.isPending}
                >
                  {t("confirmCancel")}
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
