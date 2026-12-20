"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { useMutation } from "@tanstack/react-query";
import { ArrowRight } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { api, ApiClientError } from "@/lib/api-client";
import { PricingCard, type PricingPlan } from "@/components/pricing/pricing-card";
import { useToast } from "@/hooks/use-toast";
import { hasPermission } from "@/config/permissions";
import type { CurrentSubscriptionView } from "@/server/subscriptions/subscription.service";
import { Card, CardContent } from "@/components/ui/card";

export interface PricingClientProps {
  plans: PricingPlan[];
  currentSubscription: CurrentSubscriptionView | null;
  currencies: string[];
  isAuthenticated: boolean;
  viewer: { userId: string | null; permissions: string[] };
  title: string;
  subtitle: string;
}

export function PricingClient({
  plans,
  currentSubscription,
  currencies,
  isAuthenticated,
  viewer,
  title,
  subtitle,
}: PricingClientProps) {
  const t = useTranslations("pricing");
  const tRoot = useTranslations();
  const locale = useLocale();
  const toast = useToast();

  const [currencyCode, setCurrencyCode] = useState(currencies[0] ?? "USD");
  const [interval, setInterval] = useState<"MONTH" | "YEAR">("MONTH");

  const canSell = hasPermission(viewer.permissions, "marketplace:sell");
  const hasSubscription = currentSubscription !== null;

  const subscribeMutation = useMutation({
    mutationFn: (planId: string) =>
      api.post<{
        checkout: { redirectUrl: string; subscriptionId: string };
      }>("/subscriptions/current", {
        planId,
        interval,
        currencyCode,
        locale,
      }),
    onSuccess: (result) => {
      window.location.assign(result.checkout.redirectUrl);
    },
    onError: (error) => {
      toast.error(
        tRoot("errors.generic"),
        error instanceof ApiClientError ? error.message : undefined,
      );
    },
  });

  const handleSelect = (planId: string) => {
    if (!isAuthenticated) return;
    subscribeMutation.mutate(planId);
  };

  return (
    <div className="relative isolate overflow-hidden">
      <div className="aurora absolute inset-0 -z-10 opacity-60" aria-hidden="true" />
      <div className="grain absolute inset-0 -z-10" aria-hidden="true" />

      <div className="mx-auto max-w-[1200px] px-4 py-20 sm:px-6">
        <header className="mx-auto max-w-2xl text-center">
          <h1 className="stage-in stage-1 text-balance text-4xl font-bold tracking-tight sm:text-5xl">
            {title}
          </h1>
          <p className="stage-in stage-2 mt-5 text-pretty text-lg leading-8 text-muted-foreground">
            {subtitle}
          </p>
          {isAuthenticated && hasSubscription && (
            <p className="stage-in stage-2 mt-4 text-sm text-muted-foreground">
              {canSell ? t("authorMemberNote") : t("currentMemberNote")}
            </p>
          )}
        </header>

        <div className="stage-in stage-3 mx-auto mt-10 flex max-w-md flex-wrap items-center justify-center gap-3">
          <div className="flex rounded-full border bg-card/70 p-1 backdrop-blur">
            {currencies.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setCurrencyCode(c)}
                className={`rounded-full px-3 py-1 text-xs font-semibold uppercase transition-colors ${
                  currencyCode === c
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground"
                }`}
              >
                {c}
              </button>
            ))}
          </div>
          <div className="flex rounded-full border bg-card/70 p-1 backdrop-blur">
            {(["MONTH", "YEAR"] as const).map((i) => (
              <button
                key={i}
                type="button"
                onClick={() => setInterval(i)}
                className={`rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
                  interval === i ? "bg-primary text-primary-foreground" : "text-muted-foreground"
                }`}
              >
                {i === "MONTH" ? t("perMonth").replace("/", "") : t("perYear").replace("/", "")}
              </button>
            ))}
          </div>
        </div>

        {plans.length === 0 ? (
          <Card className="stage-in stage-4 mt-12">
            <CardContent className="p-10 text-center">
              <p className="text-muted-foreground">{t("noPlans")}</p>
            </CardContent>
          </Card>
        ) : (
          <div className="stage-in stage-4 mt-12 grid gap-6 lg:grid-cols-3">
            {plans.map((plan) => (
              <PricingCard
                key={plan.id}
                plan={plan}
                currencyCode={currencyCode}
                interval={interval}
                isCurrent={currentSubscription?.planId === plan.id}
                onSelect={handleSelect}
                loading={subscribeMutation.isPending}
                disabled={!isAuthenticated || subscribeMutation.isPending}
              />
            ))}
          </div>
        )}

        {!isAuthenticated && (
          <div className="stage-in stage-5 mt-10 text-center">
            <Link
              href="/register"
              className="group inline-flex h-11 items-center gap-2 rounded-lg bg-primary px-6 text-sm font-semibold text-primary-foreground shadow-lg shadow-[hsl(var(--ink)/0.25)] transition-transform hover:-translate-y-0.5"
            >
              {tRoot("nav.register")}
              <ArrowRight
                className="h-4 w-4 transition-transform group-hover:translate-x-1 rtl:rotate-180"
                aria-hidden="true"
              />
            </Link>
          </div>
        )}
      </div>
    </div>
  );
}
