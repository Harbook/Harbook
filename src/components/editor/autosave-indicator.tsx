"use client";

import { useTranslations } from "next-intl";
import { AlertTriangle, Check, RefreshCw } from "lucide-react";
import { Button, Spinner } from "@/components/ui";
import { formatRelativeTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { AutosaveStatus } from "@/hooks/use-autosave";

export interface AutosaveIndicatorProps {
  status: AutosaveStatus;
  lastSavedAt: string | null;
  locale: string;
  error?: string | null;
  onSaveNow(): void;
  onReload(): void;
  className?: string;
}

export function AutosaveIndicator({
  status,
  lastSavedAt,
  locale,
  error,
  onSaveNow,
  onReload,
  className,
}: AutosaveIndicatorProps) {
  const t = useTranslations("editor");

  if (status === "conflict") {
    return (
      <div
        className={cn("flex flex-wrap items-center gap-2 text-xs text-warning", className)}
        role="alert"
      >
        <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
        <span>{t("autosaveConflict")}</span>
        <span className="hidden text-muted-foreground sm:inline">{t("conflictHint")}</span>
        <Button variant="outline" size="sm" className="h-7" onClick={onReload}>
          <RefreshCw className="me-1.5 h-3 w-3" aria-hidden="true" />
          {t("reload")}
        </Button>
      </div>
    );
  }

  if (status === "error") {
    return (
      <div
        className={cn("flex flex-wrap items-center gap-2 text-xs text-destructive", className)}
        role="alert"
      >
        <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
        <span>{t("autosaveError")}</span>
        {error && <span className="hidden text-muted-foreground sm:inline">{error}</span>}
        <Button variant="outline" size="sm" className="h-7" onClick={onSaveNow}>
          {t("saveNow")}
        </Button>
      </div>
    );
  }

  if (status === "saving" || status === "pending") {
    return (
      <div
        className={cn("flex items-center gap-2 text-xs text-muted-foreground", className)}
        aria-live="polite"
      >
        <Spinner size="sm" />
        <span>{t("autosaveSaving")}</span>
      </div>
    );
  }

  if (status === "saved" && lastSavedAt) {
    return (
      <div
        className={cn("flex items-center gap-2 text-xs text-muted-foreground", className)}
        aria-live="polite"
      >
        <Check className="h-3.5 w-3.5 text-success" aria-hidden="true" />
        <span>{t("autosaveSaved", { time: formatRelativeTime(lastSavedAt, locale) })}</span>
      </div>
    );
  }

  return (
    <div className={cn("flex items-center gap-2 text-xs text-muted-foreground", className)}>
      <Button variant="ghost" size="sm" className="h-7" onClick={onSaveNow}>
        {t("saveNow")}
      </Button>
    </div>
  );
}
