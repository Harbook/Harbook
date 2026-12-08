"use client";

import { useEffect } from "react";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
// import { Card, CardContent, Spinner } from "@/components/ui";
import { Card, CardContent } from "@/components/ui/card";
import { Spinner } from "@/components/ui/spinner";
import { useRouter } from "@/i18n/navigation";

/**
 * Safety net: providers are configured to redirect to /api/v1/oauth/callback.
 * If a provider ever lands here instead, we forward the code/state to the API
 * (which owns the state-cookie validation and session creation).
 */
export default function OAuthCallbackPage() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const t = useTranslations("common");

  useEffect(() => {
    const code = searchParams.get("code");
    const state = searchParams.get("state");
    const error = searchParams.get("error");

    if (error) {
      router.replace("/login?error=oauth_denied");
      return;
    }
    if (code && state) {
      const target = `/api/v1/oauth/callback?code=${encodeURIComponent(code)}&state=${encodeURIComponent(state)}`;
      window.location.replace(target);
      return;
    }
    router.replace("/login");
  }, [searchParams, router]);

  return (
    <Card className="w-full max-w-md">
      <CardContent className="flex flex-col items-center gap-3 p-10">
        <Spinner size="lg" />
        <p className="text-sm text-muted-foreground">{t("loading")}</p>
      </CardContent>
    </Card>
  );
}
