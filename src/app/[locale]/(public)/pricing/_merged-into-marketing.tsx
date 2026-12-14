import type { Metadata } from "next";
import { cookies } from "next/headers";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { ACCESS_TOKEN_COOKIE } from "@/config/constants";
import { ROLE_PERMISSIONS } from "@/config/permissions";
import { verifyAccessToken } from "@/server/auth/jwt.service";
import { listPlans } from "@/server/subscriptions/plans.service";
import { getCurrentSubscription } from "@/server/subscriptions/subscription.service";
import { listActiveCurrencies } from "@/server/marketplace/pricing.service";
import { PricingClient } from "./pricing-client";

export const metadata: Metadata = {
  title: "Pricing",
  description: "Choose the plan that fits your publishing goals.",
};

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
  const viewer = session
    ? { userId: session.sub, permissions: [...ROLE_PERMISSIONS[session.role]] }
    : { userId: null, permissions: [] };

  const [plansResult, currentSubscription, currencies] = await Promise.all([
    listPlans({ page: 1, pageSize: 50, activeOnly: true }),
    session ? getCurrentSubscription(session.sub) : Promise.resolve(null),
    listActiveCurrencies(),
  ]);

  return (
    <PricingClient
      plans={plansResult.items}
      currentSubscription={currentSubscription}
      currencies={currencies.map((c) => c.code)}
      isAuthenticated={!!session}
      viewer={viewer}
      title={t("title")}
      subtitle={t("subtitle")}
    />
  );
}