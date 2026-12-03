import type { Metadata } from "next";
import { cookies } from "next/headers";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { redirect } from "@/i18n/navigation";
import { ACCESS_TOKEN_COOKIE } from "@/config/constants";
import { verifyAccessToken } from "@/server/auth/jwt.service";
import { getMyProfile } from "@/server/users/user.service";
import { ChangePasswordForm } from "@/components/forms/change-password-form";
import { TwoFactorManager } from "@/components/settings/two-factor-manager";
import { PageHeader } from "@/components/shared/page-header";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "settings" });
  return { title: t("security"), robots: { index: false, follow: false } };
}

export default async function AdminSecuritySettingsPage({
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
    redirect({ href: "/login", locale });
    return null; // unreachable at runtime, but narrows `session` for TS
  }

  await getMyProfile(session.sub);

  const t = await getTranslations("settings");

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader title={t("security")} description={t("securityDesc")} />
      <ChangePasswordForm />
      <TwoFactorManager />
    </div>
  );
}
