import { Suspense } from "react";
import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { buildPageMetadata } from "@/server/seo/metadata";
import { TwoFactorForm } from "@/components/forms/two-factor-form";
import { LoadingState } from "@/components/shared/loading-state";

/**
 * CHANGE (seo): unique description, and NOINDEX — unlike login/register, this
 * page is meaningless without an in-flight sign-in challenge, so it has no
 * search value and must never appear in results.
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
    title: t("twoFactorTitle"),
    description: tSeo("twoFactorDesc", {
      defaultValue: "Enter your two-factor authentication code to finish signing in to Harbook.",
    }),
    path: "/two-factor",
    noIndex: true,
  });
}

export default async function TwoFactorPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  return (
    <Suspense fallback={<LoadingState />}>
      <TwoFactorForm />
    </Suspense>
  );
}