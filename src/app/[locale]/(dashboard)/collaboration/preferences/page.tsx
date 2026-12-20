"use client";

import { useTranslations } from "next-intl";
import { ChevronLeft } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { PageHeader } from "@/components/shared/page-header";
import { DiscoveryPreferencesForm } from "@/components/collaboration/discovery-preferences-form";

export default function CollaborationPreferencesPage() {
  const t = useTranslations("collaboration.discovery");

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <Link
        href="/collaboration"
        className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ChevronLeft className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
        {t("backToCollaboration")}
      </Link>
      <PageHeader title={t("pageTitle")} description={t("pageSubtitle")} />
      <DiscoveryPreferencesForm />
    </div>
  );
}
