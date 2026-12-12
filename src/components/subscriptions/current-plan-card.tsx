"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useLocale, useTranslations } from "next-intl";
import { Check, Sparkles, X } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { api, ApiClientError } from "@/lib/api-client";
import { Badge, Button, Card, CardContent } from "@/components/ui";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { useToast } from "@/hooks/use-toast";
import { formatDate } from "@/lib/format";
import { PLAN_FEATURE_CATALOG } from "@/config/features";
import type { CurrentSubscriptionView } from "@/server/subscriptions/subscription.service";

export interface CurrentPlanCardProps {
  subscription: CurrentSubscriptionView;
  /** Optional override; without it the card links straight to the pricing page. */
  onUpgrade?(): void;
}

/**
 * Feature keys use dots ("ai.suggest") while translation keys are camelCase
 * ("planFeatures.aiSuggest"). next-intl treats dots as nesting separators, so
 * the catalog must map key -> labelKey and be translated from the root.
 */
const FEATURE_LABELS = new Map<string, (typeof PLAN_FEATURE_CATALOG)[number]["labelKey"]>(
  PLAN_FEATURE_CATALOG.map((feature) => [feature.key, feature.labelKey]),
);

const STATUS_VARIANT: Record<
  string,
  "success" | "warning" | "destructive" | "secondary" | "default"
> = {
  ACTIVE: "success",
  TRIALING: "default",
  PAST_DUE: "warning",
  UNPAID: "destructive",
  CANCELED: "secondary",
  INCOMPLETE: "secondary",
};

export function CurrentPlanCard({ subscription, onUpgrade }: CurrentPlanCardProps) {
  const t = useTranslations("pricing");
  const tLimits = useTranslations("planLimits");
  const tCommon = useTranslations("common");
  const tRoot = useTranslations();
  const locale = useLocale();
  const toast = useToast();
  const queryClient = useQueryClient();

  const [cancelOpen, setCancelOpen] = useState(false);

  const endsAtPeriod = Boolean(subscription.currentPeriodEnd);
  const trialing =
    subscription.status === "TRIALING" &&
    subscription.trialEndsAt !== null &&
    new Date(subscription.trialEndsAt).getTime() > Date.now();

  const cancelMutation = useMutation({
    mutationFn: (immediately: boolean) =>
      api.del("/subscriptions/current", {
        body: { subscriptionId: subscription.id, immediately },
      }),
    onSuccess: () => {
      toast.success(t("subscriptionCanceled"));
      // Refresh every subscription surface: billing card and history page.
      void queryClient.invalidateQueries({ queryKey: ["subscriptions"] });
      setCancelOpen(false);
    },
    onError: (error) => {
      toast.error(
        tRoot("errors.generic"),
        error instanceof ApiClientError ? error.message : undefined,
      );
    },
  });

  const limits = [
    { label: tLimits("aiMonthlyRequests"), value: subscription.limits.aiMonthlyRequests },
    { label: tLimits("aiMonthlyTokens"), value: subscription.limits.aiMonthlyTokens },
    { label: tLimits("maxBooks"), value: subscription.limits.maxBooks },
    { label: tLimits("maxDrafts"), value: subscription.limits.maxDrafts },
    {
      label: tLimits("platformFeeBps"),
      value: `${(subscription.limits.platformFeeBps / 100).toFixed(2)}%`,
    },
  ];

  return (
    <>
      <Card className="ink-card overflow-hidden">
        <div className="h-2 bg-gradient-to-r from-[hsl(var(--ink))] via-[hsl(var(--amber))] to-[hsl(var(--teal))]" />
        <CardContent className="space-y-5 p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-xl font-semibold">{subscription.planName}</h3>
                <Badge variant={STATUS_VARIANT[subscription.status] ?? "secondary"}>
                  <Sparkles className="me-1 h-3 w-3" aria-hidden="true" />
                  {subscription.status}
                </Badge>
              </div>
              <p className="text-sm text-muted-foreground">{subscription.planKey}</p>
            </div>

            {!subscription.cancelAtPeriodEnd &&
              (onUpgrade ? (
                <Button variant="outline" size="sm" onClick={onUpgrade}>
                  {t("changePlan")}
                </Button>
              ) : (
                <Button asChild variant="outline" size="sm">
                  <Link href="/pricing">{t("changePlan")}</Link>
                </Button>
              ))}
          </div>

          <div className="grid gap-3 rounded-lg border bg-muted/40 p-4 sm:grid-cols-2">
            {limits.map((limit) => (
              <div key={limit.label}>
                <p className="text-xs text-muted-foreground">{limit.label}</p>
                <p className="text-sm font-semibold tabular-nums">{limit.value}</p>
              </div>
            ))}
          </div>

          {subscription.features.length > 0 && (
            <ul className="grid gap-1.5 sm:grid-cols-2">
              {subscription.features.map((feature) => {
                const labelKey = FEATURE_LABELS.get(feature);
                return (
                  <li key={feature} className="flex items-center gap-2 text-sm">
                    <Check className="teal-text h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{labelKey ? tRoot(labelKey) : feature}</span>
                  </li>
                );
              })}
            </ul>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
            <div className="text-sm text-muted-foreground">
              {subscription.currentPeriodEnd ? (
                subscription.cancelAtPeriodEnd ? (
                  <span className="text-[hsl(var(--amber))]">
                    {t("cancelsOn", { date: formatDate(subscription.currentPeriodEnd, locale) })}
                  </span>
                ) : trialing && subscription.trialEndsAt ? (
                  <span>
                    {t("trialEndsOn", { date: formatDate(subscription.trialEndsAt, locale) })}
                  </span>
                ) : (
                  <span>
                    {t("renewsOn", { date: formatDate(subscription.currentPeriodEnd, locale) })}
                  </span>
                )
              ) : (
                <span>{t("activeSubscription")}</span>
              )}
            </div>

            {!subscription.cancelAtPeriodEnd && (
              <Button variant="ghost" size="sm" onClick={() => setCancelOpen(true)}>
                <X className="me-1 h-4 w-4" aria-hidden="true" />
                {t("cancel")}
              </Button>
            )}
          </div>
        </CardContent>
      </Card>

      <ConfirmDialog
        open={cancelOpen}
        onOpenChange={setCancelOpen}
        title={t("cancelSubscriptionTitle")}
        description={
          endsAtPeriod && subscription.currentPeriodEnd
            ? t("accessUntil", { date: formatDate(subscription.currentPeriodEnd, locale) })
            : t("cancelImmediateBody")
        }
        confirmLabel={endsAtPeriod ? t("cancelAtPeriodEnd") : t("cancelImmediately")}
        cancelLabel={tCommon("cancel")}
        destructive
        onConfirm={async () => {
          await cancelMutation.mutateAsync(!endsAtPeriod);
        }}
      />
    </>
  );
}
