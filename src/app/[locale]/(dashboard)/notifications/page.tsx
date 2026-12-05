import type { Metadata } from "next";
import { cookies } from "next/headers";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { redirect } from "@/i18n/navigation";
import { ACCESS_TOKEN_COOKIE } from "@/config/constants";
import { verifyAccessToken } from "@/server/auth/jwt.service";
import { NotificationsInbox } from "./inbox";

/**
 * Unified notifications route.
 *
 * Merges two previous behaviours:
 *  1. The public guard  — anonymous visitors are sent to login with a return
 *     path, so shared links and the public nav never dead-end.
 *  2. The dashboard inbox — signed-in users get filters, pagination and
 *     mark-as-read, inside the dashboard shell (sidebar + header).
 *
 * The guard runs on the server BEFORE any client code loads, which also
 * removes the redirect loop the old public page had (it redirected to
 * "/notifications" from within "/notifications").
 */

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "notifications" });
  return {
    title: t("title"),
    description: t("subtitle"),
    robots: { index: false, follow: false },
  };
}

export default async function NotificationsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);

  const store = await cookies();
  const token = store.get(ACCESS_TOKEN_COOKIE)?.value;
  const session = token ? await verifyAccessToken(token) : null;

  if (!session) {
    redirect({
      href: `/login?next=${encodeURIComponent("/notifications")}`,
      locale,
    });
    return null;
  }

  return <NotificationsInbox />;
}
