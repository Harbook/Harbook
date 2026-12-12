"use client";

import { useMemo, useState } from "react";
import { Controller, useForm, type Path } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useLocale, useTranslations } from "next-intl";
import { useSearchParams } from "next/navigation";
import { z } from "zod";
import { Link, useRouter } from "@/i18n/navigation";
// import { ApiClientError } from "@/lib/api-client";
import { isTwoFactorChallenge } from "@/types/auth.types";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  authErrorKey,
  fieldErrorsFrom,
  normalizeNextPath,
  TWO_FACTOR_STORAGE_KEY,
  useAuth,
} from "@/hooks/use-auth";
import { Checkbox } from "../ui/checkbox";
import {
  GoogleIcon,
  GitHubIcon,
  GitLabIcon,
  BitbucketIcon,
  SalesforceIcon,
} from "@/components/icons/oauth-icons";

interface FormValues {
  email: string;
  password: string;
  rememberMe: boolean;
}

const OAUTH_ERROR_KEYS: Record<string, string> = {
  oauth: "auth.oauthFailed",
  oauth_config: "auth.oauthNotConfigured",
  oauth_denied: "auth.oauthDenied",
  oauth_email: "auth.oauthEmailTaken",
};

export function LoginForm() {
  const t = useTranslations("auth");
  const tNav = useTranslations("nav");
  const tRoot = useTranslations();
  const locale = useLocale();
  const router = useRouter();
  const searchParams = useSearchParams();
  const { login } = useAuth();

  const next = normalizeNextPath(searchParams.get("next"));
  const [rootError, setRootError] = useState<string | null>(() => {
    const code = searchParams.get("error");
    return code && OAUTH_ERROR_KEYS[code] ? tRoot(OAUTH_ERROR_KEYS[code]) : null;
  });

  const schema = useMemo(
    () =>
      z.object({
        email: z.string().min(1, t("fieldRequired")).email(t("invalidEmail")),
        password: z.string().min(1, t("fieldRequired")),
        rememberMe: z.boolean(),
      }),
    [t],
  );

  const {
    register,
    handleSubmit,
    control,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { email: "", password: "", rememberMe: true },
  });

  const onSubmit = handleSubmit(async (values) => {
    setRootError(null);
    try {
      const result = await login(values);
      if (isTwoFactorChallenge(result)) {
        sessionStorage.setItem(
          TWO_FACTOR_STORAGE_KEY,
          JSON.stringify({ challengeToken: result.challengeToken, next }),
        );
        router.push("/two-factor");
        return;
      }
      router.push(next);
    } catch (error) {
      for (const { name, message } of fieldErrorsFrom(error)) {
        setError(name as Path<FormValues>, { message });
      }
      setRootError(tRoot(authErrorKey(error)));
    }
  });

  const startOAuth = (provider: "google" | "github" | "gitlab" | "bitbucket" | "salesforce") => {
    window.location.assign(
      `/api/v1/oauth/${provider}?locale=${locale}&next=${encodeURIComponent(next)}`,
    );
  };

  return (
    <Card className="w-full max-w-md">
      <CardHeader className="text-center">
        <CardTitle className="text-2xl">{t("loginTitle")}</CardTitle>
        <CardDescription>{t("loginSubtitle")}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {rootError && (
          <div
            role="alert"
            className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive"
          >
            {rootError}
          </div>
        )}

        <form onSubmit={onSubmit} className="space-y-4" noValidate>
          <Input
            label={t("email")}
            type="email"
            autoComplete="email"
            error={errors.email?.message}
            {...register("email")}
          />
          <Input
            label={t("password")}
            type="password"
            autoComplete="current-password"
            error={errors.password?.message}
            {...register("password")}
          />

          <div className="flex items-center justify-between">
            <Controller
              control={control}
              name="rememberMe"
              render={({ field }) => (
                <Checkbox
                  label={t("rememberMe")}
                  checked={field.value}
                  onCheckedChange={field.onChange}
                />
              )}
            />
            <Link href="/forgot-password" className="text-sm text-primary hover:underline">
              {t("forgotPassword")}
            </Link>
          </div>

          <Button type="submit" className="w-full" loading={isSubmitting}>
            {tNav("login")}
          </Button>
        </form>

        <div className="flex items-center gap-3 text-xs uppercase text-muted-foreground">
          <span className="h-px flex-1 bg-border" />
          {t("orContinueWith")}
          <span className="h-px flex-1 bg-border" />
        </div>

        <div className="grid grid-cols-5 gap-2">
          <Button
            type="button"
            variant="outline"
            className="flex items-center justify-center p-2"
            onClick={() => startOAuth("google")}
            aria-label={t("google")}
          >
            <GoogleIcon className="h-5 w-5" />
          </Button>
          <Button
            type="button"
            variant="outline"
            className="flex items-center justify-center p-2"
            onClick={() => startOAuth("github")}
            aria-label={t("github")}
          >
            <GitHubIcon className="h-5 w-5" />
          </Button>
          <Button
            type="button"
            variant="outline"
            className="flex items-center justify-center p-2"
            onClick={() => startOAuth("gitlab")}
            aria-label={t("gitlab")}
          >
            <GitLabIcon className="h-5 w-5" />
          </Button>
          <Button
            type="button"
            variant="outline"
            className="flex items-center justify-center p-2"
            onClick={() => startOAuth("bitbucket")}
            aria-label={t("bitbucket")}
          >
            <BitbucketIcon className="h-5 w-5" />
          </Button>
          <Button
            type="button"
            variant="outline"
            className="flex items-center justify-center p-2"
            onClick={() => startOAuth("salesforce")}
            aria-label={t("salesforce")}
          >
            <SalesforceIcon className="h-5 w-5" />
          </Button>
        </div>

        <p className="text-center text-sm text-muted-foreground">
          {t("noAccount")}{" "}
          <Link
            href={`/register?next=${encodeURIComponent(next)}`}
            className="font-medium text-primary hover:underline"
          >
            {tNav("register")}
          </Link>
        </p>
      </CardContent>
    </Card>
  );
}
