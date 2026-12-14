"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useTranslations } from "next-intl";
import { useSearchParams } from "next/navigation";
import { KeyRound, Mail, ShieldCheck } from "lucide-react";
import { z } from "zod";
import { Link, useRouter } from "@/i18n/navigation";
import {
  authErrorKey,
  normalizeNextPath,
  TWO_FACTOR_STORAGE_KEY,
  useAuth,
} from "@/hooks/use-auth";
import { ApiClientError } from "@/lib/api-client";
import { EMAIL_CODE_RESEND_COOLDOWN_SECONDS } from "@/config/constants";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../ui/card";
import { Input } from "../ui/input";
import { Button } from "../ui/button";

interface FormValues {
  code: string;
}

interface ChallengeData {
  challengeToken: string;
  next: string;
}

/**
 * Handles both challenge transports:
 *  - password login  → challengeToken stored in sessionStorage by LoginForm
 *  - OAuth login     → ?oauth=1, challenge lives in an httpOnly cookie and
 *                      the server reads it directly (no token in JS memory)
 */
export function TwoFactorForm() {
  const t = useTranslations("auth");
  const tRoot = useTranslations();
  const router = useRouter();
  const searchParams = useSearchParams();
  const isOAuthChallenge = searchParams.get("oauth") === "1";
  const { completeTwoFactor, requestEmailCode } = useAuth();

  const [challenge, setChallenge] = useState<ChallengeData | null>(null);
  const [ready, setReady] = useState(false);
  const [rootError, setRootError] = useState<string | null>(null);
  const [usingBackup, setUsingBackup] = useState(false);
  const [emailSentTo, setEmailSentTo] = useState<string | null>(null);
  const [sendingEmail, setSendingEmail] = useState(false);
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    const raw = sessionStorage.getItem(TWO_FACTOR_STORAGE_KEY);
    if (raw) {
      try {
        setChallenge(JSON.parse(raw) as ChallengeData);
      } catch {
        sessionStorage.removeItem(TWO_FACTOR_STORAGE_KEY);
        if (!isOAuthChallenge) {
          router.replace("/login");
          return;
        }
      }
    } else if (!isOAuthChallenge) {
      router.replace("/login");
      return;
    }
    setReady(true);
  }, [router, isOAuthChallenge]);

  // Resend cooldown ticker.
  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setTimeout(() => setCooldown((s) => s - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  // Undefined in OAuth mode → the server falls back to the httpOnly cookie.
  const challengeToken = challenge?.challengeToken;

  const schema = useMemo(
    () =>
      z.object({
        code: z
          .string()
          .trim()
          .min(6, t("invalidCode"))
          .max(20),
      }),
    [t],
  );

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { code: "" },
  });

  const onSubmit = handleSubmit(async (values) => {
    setRootError(null);
    try {
      await completeTwoFactor(challengeToken, values.code);
      sessionStorage.removeItem(TWO_FACTOR_STORAGE_KEY);
      router.push(normalizeNextPath(challenge?.next));
    } catch (error) {
      if (error instanceof ApiClientError && error.code === "UNAUTHORIZED") {
        setRootError(t("invalidCode"));
      } else {
        setRootError(tRoot(authErrorKey(error)));
      }
    }
  });

  const sendEmailCode = useCallback(async () => {
    setRootError(null);
    setSendingEmail(true);
    try {
      const result = await requestEmailCode(challengeToken);
      setEmailSentTo(result.maskedEmail);
      setCooldown(EMAIL_CODE_RESEND_COOLDOWN_SECONDS);
    } catch (error) {
      setRootError(tRoot(authErrorKey(error)));
    } finally {
      setSendingEmail(false);
    }
  }, [challengeToken, requestEmailCode, tRoot]);

  if (!ready) {
    return null;
  }

  return (
    <Card className="w-full max-w-md">
      <CardHeader className="text-center">
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-primary/10">
          {usingBackup ? (
            <KeyRound className="h-6 w-6 text-primary" />
          ) : (
            <ShieldCheck className="h-6 w-6 text-primary" />
          )}
        </div>
        <CardTitle className="text-2xl">
          {usingBackup ? t("useBackupCode") : t("twoFactorTitle")}
        </CardTitle>
        <CardDescription>
          {usingBackup ? t("backupCodeSubtitle") : t("twoFactorSubtitle")}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {rootError && (
          <div role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">
            {rootError}
          </div>
        )}

        <form onSubmit={onSubmit} className="space-y-4" noValidate>
          <Input
            label={usingBackup ? t("backupCode") : t("verificationCode")}
            type="text"
            inputMode={usingBackup ? "text" : "numeric"}
            autoComplete="one-time-code"
            autoFocus
            placeholder={usingBackup ? "XXXXXXXX-XXXXXXXX" : "000000"}
            error={errors.code?.message}
            {...register("code")}
          />
          <Button type="submit" className="w-full" loading={isSubmitting}>
            {t("verify")}
          </Button>
        </form>

        {/* Alternative second factor: one-time code by email */}
        <div className="space-y-2 rounded-md border px-3 py-3">
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Mail className="h-4 w-4 shrink-0" aria-hidden="true" />
            {emailSentTo ? t("emailCodeSent", { email: emailSentTo }) : t("emailCodeHint")}
          </div>
          <button
            type="button"
            onClick={() => void sendEmailCode()}
            disabled={sendingEmail || cooldown > 0}
            className="text-sm font-medium text-primary hover:underline disabled:cursor-not-allowed disabled:opacity-60"
          >
            {cooldown > 0
              ? t("resendIn", { seconds: cooldown })
              : t("sendEmailCode")}
          </button>
        </div>

        <div className="text-center text-sm">
          <button
            type="button"
            onClick={() => setUsingBackup(!usingBackup)}
            className="text-primary hover:underline"
          >
            {usingBackup ? t("useAuthenticatorApp") : t("useBackupCodeInstead")}
          </button>
        </div>
        <div className="text-center text-sm">
          <Link href="/login" className="text-muted-foreground hover:text-foreground">
            {t("backToLogin")}
          </Link>
        </div>
      </CardContent>
    </Card>
  );
}