import { setRequestLocale } from "next-intl/server";
import { redirect } from "@/i18n/navigation";

/**
 * Legacy entry point. Older links and bookmarks point at /home; the real
 * dashboard lives at /dashboard, so this route forwards permanently.
 */
export default async function HomeRedirectPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  redirect({ href: "/dashboard", locale });
}
