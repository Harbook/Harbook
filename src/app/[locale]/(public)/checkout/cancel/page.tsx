"use client";

import { useTranslations } from "next-intl";
import { XCircle } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { Link } from "@/i18n/navigation";
import { Button } from "@/components/ui/button";

export default function CheckoutCancelPage() {
  const t = useTranslations("checkout");

  return (
    <div className="mx-auto max-w-2xl px-4 py-12">
      <div className="text-center">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-destructive/10">
          <XCircle className="h-10 w-10 text-destructive" />
        </div>
        <PageHeader title={t("cancelTitle")} description={t("cancelDesc")} className="mt-4" />
      </div>

      {/*
        CHANGE (i18n): `checkout.browseMore` and `checkout.viewLibrary` do not
        exist in the message catalog and rendered as missing-message errors.
        Use the keys that are actually defined.
      */}
      <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:justify-center">
        <Link href="/explore">
          <Button variant="outline">{t("backToExplore")}</Button>
        </Link>
        <Link href="/library">
          <Button>{t("goToLibrary")}</Button>
        </Link>
      </div>
    </div>
  );
}
