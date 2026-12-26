import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { buildPageMetadata } from "@/server/seo/metadata";
import { ContactClient } from "./contact-client";

/**
 * CHANGE (seo): ROOT FIX — this route was a "use client" page, and client
 * components CANNOT export generateMetadata. It therefore had ZERO metadata
 * and inherited the site-wide tagline description in Google.
 *
 * The interactive form moved verbatim to ./contact-client.tsx; this server
 * shell owns the metadata (unique description from contact.subtitle,
 * locale-aware canonical, hreflang, OG/Twitter) and nothing else.
 * Behaviour, validation, API calls and UI are 100% unchanged.
 */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "contact" });
  return buildPageMetadata({
    locale,
    title: t("title"),
    description: t("subtitle"),
    path: "/contact",
  });
}

export default async function ContactPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <ContactClient />;
}