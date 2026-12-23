"use client";

import { AlertTriangle } from "lucide-react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import { Button } from "../ui/button";
import { Logo } from "./logo";

export interface ErrorStateProps {
  title?: string;
  description?: string;
  onRetry?: () => void;
  className?: string;
}

/**
 * Inline error placeholder used by pages and lists.
 * Requires the locale layout providers (next-intl + branding) to be mounted,
 * which is always true for in-page states. Do not reuse it inside
 * global-error.tsx, where the root layout is replaced.
 */
export function ErrorState({ title, description, onRetry, className }: ErrorStateProps) {
  const t = useTranslations("errors");
  const tCommon = useTranslations("common");

  return (
    <div
      className={cn("flex flex-col items-center justify-center gap-3 py-12 text-center", className)}
    >
      <Logo showText className="mb-1" />

      <span className="flex h-12 w-12 items-center justify-center rounded-full bg-destructive/10 text-destructive">
        <AlertTriangle className="h-6 w-6" aria-hidden="true" />
      </span>

      <h3 className="text-base font-semibold">{title ?? t("generic")}</h3>
      <p className="max-w-sm text-sm text-muted-foreground">{description ?? t("generic")}</p>

      {onRetry && (
        <Button variant="outline" size="sm" onClick={onRetry} className="mt-2">
          {tCommon("retry")}
        </Button>
      )}
    </div>
  );
}
