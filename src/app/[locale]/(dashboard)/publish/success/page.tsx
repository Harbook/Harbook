"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { api } from "@/lib/api-client";
// import { Card, CardContent, Spinner } from "@/components/ui";
import { PublishSuccessCard } from "@/components/dashboard/publish-success-card";
import { EmptyState } from "@/components/shared/empty-state";
import { Check } from "lucide-react";
import type { PublicationSuccessData } from "@/components/dashboard/publish-success-card";
import { Card, CardContent } from "@/components/ui/card";
import { Spinner } from "@/components/ui/spinner";
function SuccessInner() {
  const t = useTranslations("dashboard.publishSuccess");
  const searchParams = useSearchParams();
  const type = (searchParams.get("type") ?? "ARTICLE").toUpperCase();
  const slug = searchParams.get("slug") ?? "";

  const { data, isLoading } = useQuery({
    queryKey: ["publish", "success", type, slug],
    queryFn: () =>
      api
        .get<{ publication: PublicationSuccessData }>("/publishing/success", {
          query: { type, slug },
        })
        .then((d) => d.publication),
    enabled: Boolean(slug) && (type === "ARTICLE" || type === "BOOK"),
  });

  if (!slug) {
    return (
      <EmptyState
        icon={Check}
        title={t("missingInfo")}
        description={t("missingInfoDesc")}
        action={
          <Link href="/dashboard">
            <span className="inline-flex h-10 items-center rounded-lg bg-primary px-5 text-sm font-semibold text-primary-foreground">
              {t("backToDashboard")}
            </span>
          </Link>
        }
      />
    );
  }

  if (isLoading) {
    return (
      <div className="flex justify-center py-20">
        <Spinner size="lg" />
      </div>
    );
  }

  if (!data) {
    return (
      <EmptyState
        icon={Check}
        title={t("notFound")}
        description={t("notFoundDesc")}
        action={
          <Link href="/dashboard">
            <span className="inline-flex h-10 items-center rounded-lg bg-primary px-5 text-sm font-semibold text-primary-foreground">
              {t("backToDashboard")}
            </span>
          </Link>
        }
      />
    );
  }

  return (
    <div className="mx-auto max-w-2xl">
      <PublishSuccessCard publication={data} />
    </div>
  );
}

export default function PublishSuccessPage() {
  const t = useTranslations("dashboard.publishSuccess");
  return (
    <div className="mx-auto max-w-3xl space-y-6 py-10">
      <div className="space-y-2 text-center">
        <h1 className="text-balance text-3xl font-bold tracking-tight">{t("pageTitle")}</h1>
        <p className="text-sm text-muted-foreground">{t("pageSubtitle")}</p>
      </div>
      <Suspense
        fallback={
          <Card>
            <CardContent className="flex justify-center py-10">
              <Spinner size="lg" />
            </CardContent>
          </Card>
        }
      >
        <SuccessInner />
      </Suspense>
    </div>
  );
}
