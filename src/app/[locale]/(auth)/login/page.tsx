import { Suspense } from "react";
import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { buildPageMetadata } from "@/server/seo/metadata";
import { LoginForm } from "@/components/forms/login-form";
import { LoadingState } from "@/components/shared/loading-state";

/**
 * CHANGE (seo): title-only metadata replaced with a unique description and a
 * locale-aware canonical + hreflang. Login stays INDEXABLE on purpose — it is
 * the destination for "Harbook login" brand queries, exactly like every major
 * platform. Guests (and crawlers) always reach the form; signed-in users are
 * redirected by the middleware.
 */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "auth" });
  const tSeo = await getTranslations({ locale, namespace: "seo" });
  return buildPageMetadata({
    locale,
    title: t("loginTitle"),
    description: tSeo("loginDesc", {
      defaultValue:
        "Sign in to Harbook to write, publish, read and manage your books, articles and earnings.",
    }),
    path: "/login",
  });
}

export default async function LoginPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  return (
    <Suspense fallback={<LoadingState />}>
      <LoginForm />
    </Suspense>
  );
}
