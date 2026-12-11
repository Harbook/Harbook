"use client";

import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { MailCheck, MailWarning } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { Input } from "@/components/ui/input";
import { ApiClientError, api } from "@/lib/api-client";
import { useAuth } from "@/hooks/use-auth";
import { LoadingState } from "@/components/shared/loading-state";

type State = "idle" | "verifying" | "success" | "error";

function VerifyEmailInner() {
  const t = useTranslations("auth");
  const tCommon = useTranslations("common");
  const searchParams = useSearchParams();
  const token = searchParams.get("token");
  const { user } = useAuth();

  const [state, setState] = useState<State>(token ? "verifying" : "idle");
  const [message, setMessage] = useState<string | null>(null);
  const [email, setEmail] = useState(user?.email ?? "");
  const [resending, setResending] = useState(false);
  const [resent, setResent] = useState(false);
  const attempted = useRef(false);

  const verify = useCallback(async (value: string) => {
    try {
      await api.post("/auth/verify-email", { token: value });
      setState("success");
    } catch (error) {
      setState("error");
      setMessage(error instanceof ApiClientError ? error.message : null);
    }
  }, []);

  useEffect(() => {
    if (!token || attempted.current) return;
    attempted.current = true;
    void verify(token);
  }, [token, verify]);

  const resend = async () => {
    if (!email) return;
    setResending(true);
    try {
      await api.post("/auth/verify-email", { resend: true, email });
      setResent(true);
    } finally {
      setResending(false);
    }
  };

  if (state === "verifying") {
    return (
      <Card className="w-full max-w-md">
        <CardContent className="flex flex-col items-center gap-3 p-10">
          <Spinner size="lg" />
          <p className="text-sm text-muted-foreground">{tCommon("loading")}</p>
        </CardContent>
      </Card>
    );
  }

  if (state === "success") {
    return (
      <Card className="w-full max-w-md">
        <CardContent className="flex flex-col items-center gap-3 p-8 text-center">
          <span className="flex h-12 w-12 items-center justify-center rounded-full bg-success/10 text-success">
            <MailCheck className="h-6 w-6" aria-hidden="true" />
          </span>
          <h2 className="text-lg font-semibold">{t("verifyEmailTitle")}</h2>
          <p className="text-sm text-muted-foreground">{t("emailVerifiedSuccess")}</p>
          <Link
            href={user ? "/dashboard" : "/login"}
            className="mt-2 text-sm font-medium text-primary hover:underline"
          >
            {user ? tCommon("next") : t("backToLogin")}
          </Link>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="w-full max-w-md">
      <CardHeader className="text-center">
        <CardTitle className="text-2xl">{t("verifyEmailTitle")}</CardTitle>
        <CardDescription>{t("verifyEmailSubtitle")}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {state === "error" && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive"
          >
            <MailWarning className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{message ?? tCommon("retry")}</span>
          </div>
        )}

        {resent ? (
          <p className="rounded-md bg-success/10 px-3 py-2 text-sm text-success">
            {t("verificationResent")}
          </p>
        ) : (
          <div className="space-y-3">
            <Input
              label={t("email")}
              type="email"
              autoComplete="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
            <Button
              className="w-full"
              onClick={() => void resend()}
              loading={resending}
              disabled={!email}
            >
              {t("resendVerification")}
            </Button>
          </div>
        )}

        <p className="text-center text-sm">
          <Link
            href={user ? "/dashboard" : "/login"}
            className="font-medium text-primary hover:underline"
          >
            {user ? tCommon("back") : t("backToLogin")}
          </Link>
        </p>
      </CardContent>
    </Card>
  );
}

export default function VerifyEmailPage() {
  return (
    <Suspense fallback={<LoadingState />}>
      <VerifyEmailInner />
    </Suspense>
  );
}
