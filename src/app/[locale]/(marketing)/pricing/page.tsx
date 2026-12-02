import type { Metadata } from "next";
import { cookies } from "next/headers";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { ACCESS_TOKEN_COOKIE } from "@/config/constants";
import { ROLE_PERMISSIONS } from "@/config/permissions";
import { verifyAccessToken } from "@/server/auth/jwt.service";
import { listPlans } from "@/server/subscriptions/plans.service";
import { getCurrentSubscription } from "@/server/subscriptions/subscription.service";
import { listActiveCurrencies } from "@/server/marketplace/pricing.service";
import { PricingClient } from "@/components/pricing/pricing-client";

/**
 * Unified pricing route.
 *
 * Merges the marketing page (i18n metadata + shared PricingClient) with the
 * public page (resolved viewer permissions), so a single URL serves both
 * anonymous visitors and signed-in subscribers.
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

  // Kept from the public variant: a resolved viewer for future permission-aware
  // pricing (e.g. hiding a plan the viewer already owns).
  const viewer = session
    ? { userId: session.sub, permissions: [...ROLE_PERMISSIONS[session.role]] }
    : { userId: null, permissions: [] };
  void viewer;

  const [plansResult, currencies, currentSubscription] = await Promise.all([
    listPlans({ page: 1, pageSize: 50, activeOnly: true }),
    listActiveCurrencies(),
    session ? getCurrentSubscription(session.sub) : Promise.resolve(null),
  ]);

  return (
    <PricingClient
      plans={plansResult.items}
      currentSubscription={currentSubscription}
      currencies={currencies.map((c) => c.code)}
      isAuthenticated={!!session}
      title={t("title")}
      subtitle={t("subtitle")}
    />
  );
}