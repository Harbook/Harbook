"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { CheckCircle2 } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { Spinner } from "@/components/ui/spinner";
import { Card, CardContent } from "@/components/ui/card";
// import { Card, CardContent, Spinner } from "@/components/ui";

export default function SubscriptionSuccessPage() {
  const t = useTranslations("checkout");
  const tNav = useTranslations("nav");
  const searchParams = useSearchParams();
  const subscriptionId = searchParams.get("subscription");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    // Webhook activation is the source of truth; give it a moment to process.
    const timer = setTimeout(() => setLoading(false), 1_500);
    return () => clearTimeout(timer);
  }, [subscriptionId]);

  return (
    <div className="mx-auto max-w-2xl px-4 py-20">
      <Card>
        <CardContent className="flex flex-col items-center gap-4 p-10 text-center">
          <span className="flex h-16 w-16 items-center justify-center rounded-full bg-[hsl(var(--teal)/0.18)]">
            {loading ? (
              <Spinner size="lg" />
            ) : (
              <CheckCircle2 className="teal-text h-8 w-8" aria-hidden="true" />
            )}
          </span>
          <h1 className="text-2xl font-bold tracking-tight">{t("successTitle")}</h1>
          <p className="max-w-md text-muted-foreground">
            Your subscription is active. You can now enjoy all the benefits of your plan.
          </p>
          {subscriptionId && (
            <p className="text-xs text-muted-foreground">
              Subscription #{subscriptionId.slice(0, 8)}
            </p>
          )}
          <div className="flex gap-2 pt-2">
            <Link
              href="/dashboard"
              className="inline-flex h-10 items-center rounded-lg bg-primary px-5 text-sm font-semibold text-primary-foreground"
            >
              {tNav("dashboard")}
            </Link>
            <Link
              href="/subscriptions"
              className="inline-flex h-10 items-center rounded-lg border px-5 text-sm font-semibold"
            >
              {tNav("subscriptions")}
            </Link>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
