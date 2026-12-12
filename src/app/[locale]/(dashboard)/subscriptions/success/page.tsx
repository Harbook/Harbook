"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { useLocale, useTranslations } from "next-intl";
import { CheckCircle2, Clock, CreditCard, XCircle } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { api } from "@/lib/api-client";
import { ErrorState } from "@/components/shared/error-state";
import { Spinner } from "@/components/ui/spinner";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { formatDate } from "@/lib/format";

interface SubscriptionRow {
  id: string;
  status: string;
  planName: string;
  planKey: string;
  interval: "MONTH" | "YEAR";
  currencyCode: string;
  currentPeriodEnd: string | null;
  trialEndsAt: string | null;
  cancelAtPeriodEnd: boolean;
  createdAt: string;
}

/**
 * Post-checkout landing page.
 *
 * The provider confirms payment asynchronously through the webhook, so this
 * page never assumes success from the redirect alone: it polls the subscription
 * until the platform reports it active, and shows an explicit pending state
 * while the confirmation is in flight.
 */
function SuccessInner() {
  const t = useTranslations("subscriptions");
  const tCommon = useTranslations("common");
  const locale = useLocale();
  const searchParams = useSearchParams();
  const subscriptionId = searchParams.get("subscription");

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["subscriptions", "success", subscriptionId],
    queryFn: () =>
      api.get<{ current: SubscriptionRow | null; subscriptions: SubscriptionRow[] }>(
        "/subscriptions/current",
        { query: { all: "true", pageSize: 20 } },
      ),
    // Keep polling only while the record is still awaiting confirmation.
    refetchInterval: (query) => {
      const state = query.state.data;
      const row =
        state?.subscriptions?.find((item) => item.id === subscriptionId) ?? state?.current ?? null;
      return row && (row.status === "ACTIVE" || row.status === "TRIALING") ? false : 4_000;
    },
  });

  if (isLoading) {
    return (
      <div className="flex justify-center py-20">
        <Spinner size="lg" />
      </div>
    );
  }
  if (isError) return <ErrorState onRetry={() => void refetch()} />;

  const row =
    data?.subscriptions?.find((item) => item.id === subscriptionId) ?? data?.current ?? null;

  const active = row?.status === "ACTIVE" || row?.status === "TRIALING";
  const canceled = row?.status === "CANCELED";
  const trialing = row?.status === "TRIALING";

  const Icon = active ? CheckCircle2 : canceled ? XCircle : Clock;
  const tone = active
    ? "bg-[hsl(var(--teal)/0.16)] teal-text"
    : canceled
      ? "bg-destructive/10 text-destructive"
      : "bg-[hsl(var(--amber)/0.16)] amber-text";

  const title = active
    ? trialing
      ? t("successTrialTitle")
      : t("successTitle")
    : canceled
      ? t("successCanceledTitle")
      : t("successPendingTitle");

  const body = active
    ? t("successBody")
    : canceled
      ? t("successCanceledBody")
      : t("successPendingBody");

  return (
    <div className="mx-auto w-full max-w-xl space-y-6 py-10">
      <Card className="ink-card grain overflow-hidden">
        <div className="h-1.5 bg-gradient-to-r from-[hsl(var(--ink))] via-[hsl(var(--amber))] to-[hsl(var(--teal))]" />
        <CardContent className="space-y-5 p-8 text-center">
          <span
            className={`mx-auto flex h-16 w-16 items-center justify-center rounded-full ${tone}`}
          >
            <Icon className="h-8 w-8" aria-hidden="true" />
          </span>

          <div className="space-y-2">
            <h1 className="text-balance text-2xl font-bold tracking-tight">{title}</h1>
            <p className="text-pretty text-sm leading-7 text-muted-foreground">{body}</p>
          </div>

          {row && (
            <div className="space-y-3 rounded-lg border bg-muted/30 p-4 text-start">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate font-semibold">{row.planName}</p>
                  <p className="truncate text-xs text-muted-foreground">{row.planKey}</p>
                </div>
                <Badge variant={active ? "success" : canceled ? "destructive" : "warning"}>
                  {row.status}
                </Badge>
              </div>

              <div className="grid gap-3 border-t pt-3 text-xs sm:grid-cols-2">
                <div>
                  <p className="text-muted-foreground">{t("monthly")}</p>
                  <p className="mt-0.5 font-medium">
                    {row.interval === "MONTH" ? t("monthly") : t("yearly")}
                  </p>
                </div>
                <div>
                  <p className="text-muted-foreground">
                    {trialing ? t("trialEndsOnLabel") : t("renewsOn")}
                  </p>
                  <p className="mt-0.5 font-medium tabular-nums">
                    {trialing && row.trialEndsAt
                      ? formatDate(row.trialEndsAt, locale)
                      : row.currentPeriodEnd
                        ? formatDate(row.currentPeriodEnd, locale)
                        : "—"}
                  </p>
                </div>
              </div>
            </div>
          )}

          {!active && !canceled && (
            <p className="flex items-center justify-center gap-2 text-xs text-muted-foreground">
              <Spinner size="sm" />
              {t("successWaiting")}
            </p>
          )}

          <div className="flex flex-wrap justify-center gap-2 border-t pt-5">
            {active ? (
              <>
                <Link
                  href="/library"
                  className="inline-flex h-10 items-center rounded-lg bg-primary px-5 text-sm font-semibold text-primary-foreground"
                >
                  {t("goToLibrary")}
                </Link>
                <Link
                  href="/subscriptions"
                  className="inline-flex h-10 items-center rounded-lg border px-5 text-sm font-medium hover:bg-accent"
                >
                  {t("manageSubscription")}
                </Link>
              </>
            ) : (
              <>
                <Link
                  href="/subscriptions"
                  className="inline-flex h-10 items-center gap-2 rounded-lg bg-primary px-5 text-sm font-semibold text-primary-foreground"
                >
                  <CreditCard className="h-4 w-4" aria-hidden="true" />
                  {t("title")}
                </Link>
                <Link
                  href="/pricing"
                  className="inline-flex h-10 items-center rounded-lg border px-5 text-sm font-medium hover:bg-accent"
                >
                  {t("viewPlans")}
                </Link>
              </>
            )}
          </div>

          <p className="text-[11px] text-muted-foreground">
            {t("successSupportHint")}{" "}
            <Link href="/settings/billing" className="font-medium text-primary hover:underline">
              {tCommon("settings")}
            </Link>
          </p>
        </CardContent>
      </Card>
    </div>
  );
}

export default function SubscriptionSuccessPage() {
  return (
    <Suspense
      fallback={
        <div className="flex justify-center py-20">
          <Spinner size="lg" />
        </div>
      }
    >
      <SuccessInner />
    </Suspense>
  );
}
