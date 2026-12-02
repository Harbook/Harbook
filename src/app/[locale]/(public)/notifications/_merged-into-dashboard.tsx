
import { cookies } from "next/headers";
import { setRequestLocale } from "next-intl/server";
import { redirect } from "@/i18n/navigation";
import { ACCESS_TOKEN_COOKIE } from "@/config/constants";
import { verifyAccessToken } from "@/server/auth/jwt.service";

/**
 * Notifications are personal. The public route exists so shared links and the
 * public navigation never dead-end: signed-in readers land on their inbox,
 * everyone else is sent to login with a return path.
 */
export default async function PublicNotificationsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);

  const store = await cookies();
  const token = store.get(ACCESS_TOKEN_COOKIE)?.value;
  const session = token ? await verifyAccessToken(token) : null;

  if (session) {
    redirect({ href: "/notifications", locale });
  }

  redirect({
    href: `/login?next=${encodeURIComponent("/notifications")}`,
    locale,
  });
}
