import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { buildPageMetadata } from "@/server/seo/metadata";
import { DmcaClient } from "./dmca-client";

/**
 * CHANGE (seo): ROOT FIX — this route was a "use client" page, and client
 * components CANNOT export generateMetadata, so it inherited the site-wide
 * tagline description. The form moved verbatim to ./dmca-client.tsx; this
 * server shell owns the metadata, drawn from the page's own intro copy.
 * The DMCA policy stays indexable — it is a legitimate public legal page.
 */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "dmca" });
  return buildPageMetadata({
    locale,
    title: t("title"),
    description: t("intro"),
    fallbackDescription: t("subtitle"),
    path: "/dmca",
  });
}

export default async function DmcaPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <DmcaClient />;
}