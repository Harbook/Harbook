import type { Metadata } from "next";
import { cookies } from "next/headers";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { ACCESS_TOKEN_COOKIE } from "@/config/constants";
import { verifyAccessToken } from "@/server/auth/jwt.service";
import { listPlans } from "@/server/subscriptions/plans.service";
import { getCurrentSubscription } from "@/server/subscriptions/subscription.service";
import { listActiveCurrencies } from "@/server/marketplace/pricing.service";
import { PricingClient } from "@/components/pricing/pricing-client";

/**
 * Single pricing route for anonymous visitors and signed-in subscribers.
 * Viewer permissions are resolved server-side only when a feature actually
 * needs them; the client derives live auth state from useAuth().
 */

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "pricing" });
  return {
    title: t("title"),
    description: t("subtitle"),
    alternates: { canonical: "/pricing" },
    openGraph: { title: t("title"), description: t("subtitle") },
  };
}

export default async function PricingPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);

  const t = await getTranslations("pricing");

  const store = await cookies();
  const token = store.get(ACCESS_TOKEN_COOKIE)?.value;
  const session = token ? await verifyAccessToken(token) : null;

  const [plansResult, currencies, currentSubscription] = await Promise.all([
    listPlans({ page: 1, pageSize: 50, activeOnly: true }),
    listActiveCurrencies(),
    session ? getCurrentSubscription(session.sub) : Promise.resolve(null),
  ]);

  return (
    <PricingClient
      plans={plansResult.items}
      currentSubscription={currentSubscription}
      currencies={currencies.map((currency) => currency.code)}
      isAuthenticated={Boolean(session)}
      title={t("title")}
      subtitle={t("subtitle")}
    />
  );
}