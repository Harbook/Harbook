import { Suspense } from "react";
import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { buildPageMetadata } from "@/server/seo/metadata";
import { RegisterForm } from "@/components/forms/register-form";
import { LoadingState } from "@/components/shared/loading-state";

/**
 * CHANGE (seo): unique description + locale canonical + hreflang. Registration
 * stays indexable — it is the primary conversion landing page for brand and
 * "publish a book online" style queries.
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
    title: t("registerTitle"),
    description: tSeo("registerDesc", {
      defaultValue:
        "Create a free Harbook account and start publishing articles and books, growing an audience and earning from your work.",
    }),
    path: "/register",
  });
}

export default async function RegisterPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  return (
    <Suspense fallback={<LoadingState />}>
      <RegisterForm />
    </Suspense>
  );
}
