"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { ChevronLeft } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { api } from "@/lib/api-client";
// import { Card, CardContent, Skeleton } from "@/components/ui";
import { ErrorState } from "@/components/shared/error-state";
import { CurrentPlanCard } from "@/components/subscriptions/current-plan-card";
import type { CurrentSubscriptionView } from "@/server/subscriptions/subscription.service";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

export default function BillingSettingsPage() {
  const t = useTranslations("settings");
  const tPricing = useTranslations("pricing");

  const [showPlans, setShowPlans] = useState(false);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["subscriptions", "current"],
    queryFn: () =>
      api.get<{ subscription: CurrentSubscriptionView | null }>("/subscriptions/current").then(
        (d) => d.subscription,
      ),
  });

  return (
    <div className="mx-auto w-full max-w-3xl space-y-6">
      <header className="space-y-1">
        <Link
          href="/settings"
          className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
        >
          <ChevronLeft className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
          {t("title")}
        </Link>
        <h1 className="text-2xl font-semibold tracking-tight">{t("billing")}</h1>
        <p className="text-sm text-muted-foreground">{t("billingDesc")}</p>
      </header>

      {isLoading ? (
        <Card>
          <CardContent className="p-6">
            <Skeleton className="h-48 w-full" />
          </CardContent>
        </Card>
      ) : isError ? (
        <ErrorState onRetry={() => void refetch()} />
      ) : data ? (
        <CurrentPlanCard subscription={data} onUpgrade={() => setShowPlans(true)} />
      ) : (
        <Card>
          <CardContent className="space-y-4 p-6 text-center">
            <p className="text-sm text-muted-foreground">
              {t("noActiveSubscription")}
            </p>
            <Link
              href="/pricing"
              className="inline-flex h-10 items-center rounded-lg bg-primary px-5 text-sm font-semibold text-primary-foreground"
            >
              {tPricing("subscribe")}
            </Link>
          </CardContent>
        </Card>
      )}
    </div>
  );
}