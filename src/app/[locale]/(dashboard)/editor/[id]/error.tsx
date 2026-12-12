"use client";

import { useEffect } from "react";
import { useTranslations } from "next-intl";
import { AlertTriangle, RotateCcw } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { Logo } from "@/components/shared/logo";

export interface EditorErrorProps {
  error: Error & { digest?: string };
  reset: () => void;
}

/**
 * Segment-level error boundary for the editor.
 *
 * Rules for error boundaries in this app:
 * - Never use `asChild` here. Radix Slot requires exactly one element child and
 *   a throwing fallback makes React retry endlessly.
 * - Never fetch data or read auth state here.
 * - Translations and branding are safe in a segment boundary because the locale
 *   and dashboard layouts stay mounted. The root `global-error.tsx` must stay
 *   dependency-free instead.
 */
export default function EditorError({ error, reset }: EditorErrorProps) {
  const t = useTranslations("errors");

  useEffect(() => {
    console.error("[editor] segment error", error);
  }, [error]);

  return (
    <div className="mx-auto w-full max-w-lg py-10" role="alert" aria-live="assertive">
      <div className="ink-card grain overflow-hidden">
        <div className="h-1.5 bg-gradient-to-r from-[hsl(var(--ink))] via-[hsl(var(--amber))] to-[hsl(var(--teal))]" />

        <div className="space-y-5 p-6 text-center">
          <div className="flex justify-center">
            <Logo showText />
          </div>

          <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-destructive/10">
            <AlertTriangle className="h-6 w-6 text-destructive" aria-hidden="true" />
          </span>

          <div className="space-y-1.5">
            <h2 className="text-lg font-semibold tracking-tight">{t("editorTitle")}</h2>
            <p className="text-sm leading-6 text-muted-foreground">{t("editorDescription")}</p>
          </div>

          <div className="flex flex-wrap justify-center gap-2">
            {/* Plain button: no asChild, no Slot, no shared wrapper. */}
            <button
              type="button"
              onClick={reset}
              className="inline-flex h-10 items-center gap-2 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90"
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              {t("tryAgain")}
            </button>
            <Link
              href="/editor"
              className="inline-flex h-10 items-center rounded-md border border-input px-4 text-sm font-medium hover:bg-accent"
            >
              {t("backToDrafts")}
            </Link>
          </div>

          {error.message && (
            <details className="text-start text-xs text-muted-foreground">
              <summary className="cursor-pointer select-none">{t("errorDetails")}</summary>
              <p className="mt-2 break-words rounded-md bg-muted p-2 font-mono">{error.message}</p>
              {error.digest && <p className="mt-1 font-mono">digest: {error.digest}</p>}
            </details>
          )}
        </div>
      </div>
    </div>
  );
}
