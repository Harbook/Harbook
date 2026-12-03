"use client";

import { useEffect } from "react";
import { useTranslations } from "next-intl";
import { AlertTriangle, RefreshCw, Home } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { CardContent, Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const t = useTranslations("errors");

  useEffect(() => {
    console.error("[GlobalError]", error);
  }, [error]);

  return (
    <div className="flex min-h-dvh items-center justify-center px-4 py-16">
      <Card className="ink-card grain max-w-md">
        <CardContent className="flex flex-col items-center gap-4 p-8 text-center">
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
            <Button onClick={reset}>
              <RefreshCw className="me-1.5 h-4 w-4" aria-hidden="true" />
              {t("retry")}
            </Button>
            <Link href="/">
              <Button variant="outline">
                <Home className="me-1.5 h-4 w-4" aria-hidden="true" />
                {t("goHome")}
              </Button>
            </Link>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
