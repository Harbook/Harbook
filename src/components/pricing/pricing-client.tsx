"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { useMutation } from "@tanstack/react-query";
import { ArrowRight } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { api, ApiClientError } from "@/lib/api-client";
import { Card, CardContent } from "@/components/ui/card";
import { PricingCard } from "@/components/pricing/pricing-card";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/use-auth";
import { cn } from "@/lib/utils";
import type { PlanView } from "@/server/subscriptions/plans.service";
import type { CurrentSubscriptionView } from "@/server/subscriptions/subscription.service";

type BillingInterval = "MONTH" | "YEAR";

export interface PricingClientProps {
  plans: PlanView[];
  currentSubscription: CurrentSubscriptionView | null;
  currencies: string[];
  isAuthenticated: boolean;
  title: string;
  subtitle: string;
}

export function PricingClient({
  plans,
  currentSubscription,
  currencies,
  isAuthenticated,
  title,
  subtitle,
}: PricingClientProps) {
  const t = useTranslations("pricing");
  const tCommon = useTranslations("common");
  const tNav = useTranslations("nav");
  const tErrors = useTranslations("errors");
  const locale = useLocale();
  const toast = useToast();
  const { status } = useAuth();

  /**
   * The server flag seeds the first paint (correct SSR markup), then live auth
   * state takes over so login/logout elsewhere is reflected without a reload.
   */
  const authed = status === "loading" ? isAuthenticated : status === "authenticated";

  const [currencyCode, setCurrencyCode] = useState(currencies[0] ?? "USD");
  // Named to avoid shadowing window.setInterval.
  const [billingInterval, setBillingInterval] = useState<BillingInterval>("MONTH");
  const [selectedPlanId, setSelectedPlanId] = useState<string | null>(null);

  const subscribe = useMutation({
    mutationFn: (planId: string) =>
      api.post<{ checkout: { redirectUrl: string } }>("/subscriptions/current", {
        planId,
        interval: billingInterval,
        currencyCode,
        locale,
      }),
    onSuccess: ({ checkout }) => {
      window.location.assign(checkout.redirectUrl);
    },
    onError: (error) => {
      setSelectedPlanId(null);
      toast.error(tErrors("generic"), error instanceof ApiClientError ? error.message : undefined);
    },
  });

  const startCheckout = (planId: string) => {
    setSelectedPlanId(planId);
    subscribe.mutate(planId);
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
        </header>

        <div className="stage-in stage-3 mx-auto mt-10 flex max-w-md flex-wrap items-center justify-center gap-3">
          {currencies.length > 1 && (
            <div className="flex rounded-full border bg-card/70 p-1 backdrop-blur">
              {currencies.map((code) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => setCurrencyCode(code)}
                  aria-pressed={currencyCode === code}
                  className={cn(
                    "rounded-full px-3 py-1 text-xs font-semibold uppercase transition-colors",
                    currencyCode === code
                      ? "bg-primary text-primary-foreground"
                      : "text-muted-foreground",
                  )}
                >
                  {code}
                </button>
              ))}
            </div>
          )}
          <div className="flex rounded-full border bg-card/70 p-1 backdrop-blur">
            {(["MONTH", "YEAR"] as const).map((value) => (
              <button
                key={value}
                type="button"
                onClick={() => setBillingInterval(value)}
                aria-pressed={billingInterval === value}
                className={cn(
                  "rounded-full px-3 py-1 text-xs font-semibold transition-colors",
                  billingInterval === value
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground",
                )}
              >
                {value === "MONTH" ? t("monthly") : t("yearly")}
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
                interval={billingInterval}
                isCurrent={currentSubscription?.planId === plan.id}
                authed={authed}
                onSelect={startCheckout}
                loading={subscribe.isPending && selectedPlanId === plan.id}
                disabled={subscribe.isPending && selectedPlanId !== plan.id}
              />
            ))}
          </div>
        )}

        {!authed && (
          <div className="stage-in stage-5 mt-10 flex flex-col items-center gap-3">
            <Link
              href="/register?next=/pricing"
              className="group inline-flex h-11 items-center gap-2 rounded-lg bg-primary px-6 text-sm font-semibold text-primary-foreground shadow-lg shadow-[hsl(var(--ink)/0.25)] transition-transform hover:-translate-y-0.5"
            >
              {tNav("register")}
              <ArrowRight
                className="h-4 w-4 transition-transform group-hover:translate-x-1 rtl:rotate-180"
                aria-hidden="true"
              />
            </Link>
            <p className="text-sm text-muted-foreground">
              {t("alreadyHaveAccount")}{" "}
              <Link
                href="/login?next=/pricing"
                className="font-medium text-primary hover:underline"
              >
                {tCommon("login")}
              </Link>
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
