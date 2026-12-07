"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { useMutation } from "@tanstack/react-query";
import { ArrowRight, Check } from "lucide-react";
import { Link, useRouter } from "@/i18n/navigation";
import { api, ApiClientError } from "@/lib/api-client";
import { Badge, Button, Card, CardContent } from "@/components/ui";
import { PricingCard } from "@/components/pricing/pricing-card";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/use-auth";
import { cn } from "@/lib/utils";

interface Plan {
  id: string;
  key: string;
  name: string;
  description: string | null;
  features: string[];
  aiMonthlyRequests: number;
  aiMonthlyTokens: number;
  maxBooks: number;
  maxDrafts: number;
  platformFeeBps: number;
  trialDays: number;
  isFeatured: boolean;
  isActive: boolean;
  sortOrder: number;
  prices: Array<{
    id: string;
    currencyCode: string;
    interval: "MONTH" | "YEAR";
    amountCents: number;
    isActive: boolean;
  }>;
}

interface CurrentSubscription {
  id: string;
  planId: string;
  planKey: string;
}

export interface PricingClientProps {
  plans: Plan[];
  currentSubscription: CurrentSubscription | null;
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
  const tErrors = useTranslations("errors");
  const locale = useLocale();
  const router = useRouter();
  const toast = useToast();
  const { user } = useAuth();

  const [currencyCode, setCurrencyCode] = useState(currencies[0] ?? "USD");
  const [interval, setInterval] = useState<"MONTH" | "YEAR">("MONTH");
  const [selectedPlanId, setSelectedPlanId] = useState<string | null>(null);

  const subscribe = useMutation({
    mutationFn: (planId: string) =>
      api.post<{ checkout: { redirectUrl: string } }>("/subscriptions/current", {
        planId,
        interval,
        currencyCode,
        locale,
      }),
    onSuccess: ({ checkout }) => {
      window.location.assign(checkout.redirectUrl);
    },
    onError: (error) => {
      setSelectedPlanId(null);
      if (!isAuthenticated) {
        router.push("/login?next=/pricing");
        return;
      }
      toast.error(tErrors("generic"), error instanceof ApiClientError ? error.message : undefined);
    },
  });

  return (
    <div className="relative isolate overflow-hidden">
      <div className="aurora absolute inset-0 -z-10 opacity-60" aria-hidden="true" />
      <div className="grain absolute inset-0 -z-10" aria-hidden="true" />

      <div className="mx-auto max-w-[1200px] px-4 py-20 sm:px-6">
        <header className="mx-auto max-w-2xl space-y-5 text-center">
          <h1 className="text-balance text-4xl font-bold tracking-tight sm:text-5xl">{title}</h1>
          <p className="text-pretty text-lg leading-8 text-muted-foreground">{subtitle}</p>
        </header>

        <div className="mx-auto mt-10 flex max-w-md flex-wrap items-center justify-center gap-3">
          <div className="flex rounded-full border bg-card/70 p-1 backdrop-blur">
            {currencies.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setCurrencyCode(c)}
                className={cn(
                  "rounded-full px-3 py-1 text-xs font-semibold uppercase transition-colors",
                  currencyCode === c
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground",
                )}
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
                className={cn(
                  "rounded-full px-3 py-1 text-xs font-semibold transition-colors",
                  interval === i ? "bg-primary text-primary-foreground" : "text-muted-foreground",
                )}
              >
                {i === "MONTH" ? t("perMonth").replace("/", "") : t("perYear").replace("/", "")}
              </button>
            ))}
          </div>
        </div>

        {plans.length === 0 ? (
          <Card className="mt-12">
            <CardContent className="p-10 text-center">
              <p className="text-muted-foreground">{t("noPlans")}</p>
            </CardContent>
          </Card>
        ) : (
          <div className="mt-12 grid gap-6 lg:grid-cols-3">
            {plans.map((plan) => {
              const price = plan.prices.find(
                (p) => p.currencyCode === currencyCode && p.interval === interval,
              );
              const isCurrent = currentSubscription?.planId === plan.id;

              return (
                <Card
                  key={plan.id}
                  className={cn(
                    "ink-card relative flex h-full flex-col",
                    plan.isFeatured &&
                      "border-[hsl(var(--ink)/0.6)] shadow-lg shadow-[hsl(var(--ink)/0.12)]",
                    isCurrent && "border-[hsl(var(--teal)/0.5)]",
                  )}
                >
                  {plan.isFeatured && (
                    <span className="absolute -top-3 start-6 inline-flex items-center gap-1 rounded-full bg-[hsl(var(--amber))] px-3 py-1 text-[11px] font-bold text-[hsl(var(--warning-foreground))]">
                      {t("mostPopular")}
                    </span>
                  )}
                  {isCurrent && (
                    <span className="absolute -top-3 end-6 inline-flex items-center gap-1 rounded-full bg-[hsl(var(--teal))] px-3 py-1 text-[11px] font-bold text-white">
                      <Check className="h-3 w-3" aria-hidden="true" />
                      {t("currentPlan")}
                    </span>
                  )}

                  <CardContent className="flex flex-1 flex-col gap-5 p-6">
                    <div>
                      <h3 className="text-xl font-semibold tracking-tight">{plan.name}</h3>
                      {plan.description && (
                        <p className="mt-1 text-sm text-muted-foreground">{plan.description}</p>
                      )}
                    </div>

                    <div className="border-y py-4">
                      {price ? (
                        <div className="flex items-baseline gap-1">
                          <span className="text-4xl font-bold tabular-nums">
                            {(price.amountCents / 100).toLocaleString(locale, {
                              style: "currency",
                              currency: price.currencyCode,
                              maximumFractionDigits: 2,
                            })}
                          </span>
                          <span className="text-sm text-muted-foreground">
                            {interval === "MONTH" ? t("perMonth") : t("perYear")}
                          </span>
                        </div>
                      ) : (
                        <div className="text-2xl font-semibold text-muted-foreground">—</div>
                      )}
                      {plan.trialDays > 0 && (
                        <p className="mt-1 text-xs text-muted-foreground">
                          {t("freeTrialDays", { count: plan.trialDays })}
                        </p>
                      )}
                    </div>

                    <ul className="space-y-2 text-sm">
                      {plan.features.slice(0, 6).map((feature) => (
                        <li key={feature} className="flex items-start gap-2">
                          <Check className="teal-text mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                          <span>{feature}</span>
                        </li>
                      ))}
                    </ul>

                    <div className="mt-auto">
                      {isCurrent ? (
                        <Badge variant="success" className="w-full justify-center py-2">
                          {t("currentPlan")}
                        </Badge>
                      ) : price ? (
                        <Button
                          className="w-full"
                          variant={plan.isFeatured ? "default" : "outline"}
                          onClick={() => {
                            setSelectedPlanId(plan.id);
                            subscribe.mutate(plan.id);
                          }}
                          loading={subscribe.isPending && selectedPlanId === plan.id}
                          disabled={!isAuthenticated && subscribe.isPending}
                        >
                          {isAuthenticated
                            ? t("subscribe")
                            : (t("loginToSubscribe" as never) ?? tCommon("login"))}
                          {!isAuthenticated && (
                            <ArrowRight
                              className="ms-1.5 h-4 w-4 rtl:rotate-180"
                              aria-hidden="true"
                            />
                          )}
                        </Button>
                      ) : (
                        <Button className="w-full" variant="outline" disabled>
                          {tCommon("comingSoon")}
                        </Button>
                      )}
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}

        {!isAuthenticated && (
          <div className="mt-10 text-center">
            <p className="text-sm text-muted-foreground">
              {t("alreadyHaveAccount" as never) ?? "Already have an account?"}{" "}
              <Link
                href="/login?next=/pricing"
                className="font-medium text-primary hover:underline"
              >
                {tCommon("login" as never) ?? "Log in"}
              </Link>
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
