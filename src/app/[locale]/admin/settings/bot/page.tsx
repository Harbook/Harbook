import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Bot } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { BotConfigPanel } from "@/components/admin/bot-config-panel";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "admin.bot" });
  return { title: t("title"), robots: { index: false, follow: false } };
}

export default async function AdminBotSettingsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);

  const t = await getTranslations("admin.bot");

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader
        title={
          <span className="flex items-center gap-2">
            <Bot className="ink-text h-6 w-6" aria-hidden="true" />
            {t("title")}
          </span>
        }
        description={t("pageDesc")}
      />
      <BotConfigPanel />
    </div>
  );
}
