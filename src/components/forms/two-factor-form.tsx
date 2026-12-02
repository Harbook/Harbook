"use client";

import { useEffect, useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useTranslations } from "next-intl";
import { ShieldCheck, KeyRound } from "lucide-react";
import { z } from "zod";
import { useRouter } from "@/i18n/navigation";
import { authErrorKey, normalizeNextPath, TWO_FACTOR_STORAGE_KEY, useAuth } from "@/hooks/use-auth";
import { ApiClientError, api } from "@/lib/api-client";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../ui/card";
import { Input } from "../ui/input";
import { Button } from "../ui/button";
import { Link } from "@/i18n/navigation";

interface FormValues {
  code: string;
}

interface ChallengeData {
  challengeToken: string;
  next: string;
}

export function TwoFactorForm() {
  const t = useTranslations("auth");
  const tRoot = useTranslations();
  const router = useRouter();
  const { completeTwoFactor } = useAuth();

  const [challenge, setChallenge] = useState<ChallengeData | null>(null);
  const [rootError, setRootError] = useState<string | null>(null);
  const [usingBackup, setUsingBackup] = useState(false);

  useEffect(() => {
    const raw = sessionStorage.getItem(TWO_FACTOR_STORAGE_KEY);
    if (!raw) {
      router.replace("/login");
      return;
    }
    try {
      setChallenge(JSON.parse(raw) as ChallengeData);
    } catch {
      sessionStorage.removeItem(TWO_FACTOR_STORAGE_KEY);
      router.replace("/login");
    }
  }, [router]);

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
    if (!challenge) return;
    setRootError(null);
    try {
      await completeTwoFactor(challenge.challengeToken, values.code);
      sessionStorage.removeItem(TWO_FACTOR_STORAGE_KEY);
      router.push(normalizeNextPath(challenge.next));
    } catch (error) {
      if (error instanceof ApiClientError && error.code === "UNAUTHORIZED") {
        setRootError(t("invalidCode"));
      } else {
        setRootError(tRoot(authErrorKey(error)));
      }
    }
  });

  if (!challenge) {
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