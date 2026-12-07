"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useLocale, useTranslations } from "next-intl";
import { Check, Sparkles, X } from "lucide-react";
import { api, ApiClientError } from "@/lib/api-client";
import { Badge, Button, Card, CardContent } from "@/components/ui";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { useToast } from "@/hooks/use-toast";
import { formatDate } from "@/lib/format";
// import { PLAN_FEATURE_CATALOG } from "@/config/features";
import type { CurrentSubscriptionView } from "@/server/subscriptions/subscription.service";

export interface CurrentPlanCardProps {
  subscription: CurrentSubscriptionView;
  onUpgrade?(): void;
}

export function CurrentPlanCard({ subscription, onUpgrade }: CurrentPlanCardProps) {
  const t = useTranslations("pricing");
  const tFeatures = useTranslations("planFeatures");
  const tLimits = useTranslations("planLimits");
  const tCommon = useTranslations("common");
  const tRoot = useTranslations();
  const locale = useLocale();
  const toast = useToast();
  const queryClient = useQueryClient();

  const [cancelOpen, setCancelOpen] = useState(false);

  const cancelMutation = useMutation({
    mutationFn: (immediately: boolean) =>
      api.del("/subscriptions/current", {
        body: { subscriptionId: subscription.id, immediately },
      } as never),
    onSuccess: () => {
      toast.success(t("cancel"));
      void queryClient.invalidateQueries({ queryKey: ["subscriptions", "current"] });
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
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-xl font-semibold">{subscription.planName}</h3>
                <Badge variant="success">
                  <Sparkles className="me-1 h-3 w-3" aria-hidden="true" />
                  {subscription.status}
                </Badge>
              </div>
              <p className="text-sm text-muted-foreground">{subscription.planKey}</p>
            </div>
            {onUpgrade && !subscription.cancelAtPeriodEnd && (
              <Button variant="outline" size="sm" onClick={onUpgrade}>
                {t("changePlan")}
              </Button>
            )}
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
              {subscription.features.map((f) => (
                <li key={f} className="flex items-center gap-2 text-sm">
                  <Check className="teal-text h-4 w-4" aria-hidden="true" />
                  {tFeatures(f as never)}
                </li>
              ))}
            </ul>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
            <div className="text-sm text-muted-foreground">
              {subscription.currentPeriodEnd ? (
                <>
                  {subscription.cancelAtPeriodEnd ? (
                    <span className="text-warning">
                      Cancels on {formatDate(subscription.currentPeriodEnd, locale)}
                    </span>
                  ) : (
                    <>
                      Renews on{" "}
                      <span className="font-semibold text-foreground">
                        {formatDate(subscription.currentPeriodEnd, locale)}
                      </span>
                    </>
                  )}
                </>
              ) : (
                <span>Active subscription</span>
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
        title={t("cancel")}
        description={
          subscription.currentPeriodEnd
            ? `Access continues until ${formatDate(subscription.currentPeriodEnd, locale)}.`
            : "This will cancel your subscription immediately."
        }
        confirmLabel={subscription.currentPeriodEnd ? "Cancel at period end" : tCommon("confirm")}
        cancelLabel={tCommon("cancel")}
        destructive
        onConfirm={() => cancelMutation.mutate(!subscription.currentPeriodEnd)}
      />
    </>
  );
}
