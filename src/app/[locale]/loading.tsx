"use client";

import { Loader2 } from "lucide-react";
import { useTranslations } from "next-intl";

export default function RootLoading() {
  const tCommon = useTranslations("common");

  return (
    <div
      className="flex min-h-[60vh] items-center justify-center px-4"
      role="status"
      aria-live="polite"
    >
      <div className="flex flex-col items-center gap-3 text-muted-foreground">
        <Loader2 className="ink-text h-8 w-8 animate-spin" aria-hidden="true" />
        <p className="text-sm">{tCommon("loading")}</p>
      </div>
    </div>
  );
}
