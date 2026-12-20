"use client";

import { useEffect } from "react";
import { useTranslations } from "next-intl";
import { AlertTriangle, Home, RefreshCw } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { Card, CardContent } from "@/components/ui/card";
import { Logo } from "@/components/shared/logo";

/**
 * Locale-level error boundary.
 *
 * The locale layout stays mounted, so translations and branding are available.
 * Keep the fallback free of data fetching and of `asChild` composition: a
 * throwing fallback makes React retry endlessly.
 */
export default function LocaleError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const t = useTranslations("errors");
  const tCommon = useTranslations("common");

  useEffect(() => {
    console.error("[LocaleError]", error);
  }, [error]);

  return (
    <div className="flex min-h-dvh items-center justify-center px-4 py-16">
      <Card className="ink-card grain max-w-md">
        <CardContent className="flex flex-col items-center gap-4 p-8 text-center">
          <Logo showText />

          <span className="flex h-14 w-14 items-center justify-center rounded-full bg-[hsl(var(--vermillion)/0.14)]">
            <AlertTriangle className="vermillion-text h-7 w-7" aria-hidden="true" />
          </span>

          <h1 className="text-balance text-2xl font-bold tracking-tight">{t("unexpectedTitle")}</h1>
          <p className="text-pretty text-sm leading-7 text-muted-foreground">
            {t("unexpectedBody")}
          </p>

          {error.digest && (
            <code className="rounded bg-muted px-3 py-1 font-mono text-[11px] text-muted-foreground">
              ref: {error.digest}
            </code>
          )}

          <div className="flex flex-wrap justify-center gap-2 pt-2">
            {/* Plain controls: never nest a button inside an anchor, and never
                use asChild inside an error fallback. */}
            <button
              type="button"
              onClick={reset}
              className="inline-flex h-10 items-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90"
            >
              <RefreshCw className="me-1.5 h-4 w-4" aria-hidden="true" />
              {tCommon("retry")}
            </button>
            <Link
              href="/"
              className="inline-flex h-10 items-center rounded-md border border-input px-4 text-sm font-medium hover:bg-accent"
            >
              <Home className="me-1.5 h-4 w-4" aria-hidden="true" />
              {t("goHome")}
            </Link>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
