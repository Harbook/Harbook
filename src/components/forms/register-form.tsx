"use client";

import { useMemo, useState } from "react";
import { useForm, type Path } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useLocale, useTranslations } from "next-intl";
import { useSearchParams } from "next/navigation";
import { z } from "zod";
import { Link, useRouter } from "@/i18n/navigation";
import { useAuth, authErrorKey, fieldErrorsFrom, normalizeNextPath } from "@/hooks/use-auth";
import { ApiClientError } from "@/lib/api-client";
import { USERNAME_REGEX } from "@/config/constants";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../ui/card";
import {
  GoogleIcon,
  GitHubIcon,
  GitLabIcon,
  BitbucketIcon,
  SalesforceIcon,
} from "@/components/icons/oauth-icons";

interface FormValues {
  name: string;
  username: string;
  email: string;
  password: string;
  confirmPassword: string;
}

export function RegisterForm() {
  const t = useTranslations("auth");
  const tNav = useTranslations("nav");
  const tRoot = useTranslations();
  const locale = useLocale();
  const router = useRouter();
  const searchParams = useSearchParams();
  const { register: registerUser } = useAuth();

  const next = normalizeNextPath(searchParams.get("next"));
  const [rootError, setRootError] = useState<string | null>(null);

  const schema = useMemo(
    () =>
      z
        .object({
          name: z.string().trim().max(100),
          username: z
            .string()
            .trim()
            .toLowerCase()
            .min(3, t("usernameRequirements"))
            .max(30, t("usernameRequirements"))
            .regex(USERNAME_REGEX, t("usernameRequirements")),
          email: z.string().min(1, t("fieldRequired")).email(t("invalidEmail")),
          password: z
            .string()
            .min(8, t("passwordRequirements"))
            .max(128)
            .regex(/[a-zA-Z]/, t("passwordRequirements"))
            .regex(/\d/, t("passwordRequirements")),
          confirmPassword: z.string().min(1, t("fieldRequired")),
        })
        .refine((data) => data.password === data.confirmPassword, {
          path: ["confirmPassword"],
          message: t("passwordsMismatch"),
        }),
    [t],
  );

  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { name: "", username: "", email: "", password: "", confirmPassword: "" },
  });

  const onSubmit = handleSubmit(async (values) => {
    setRootError(null);
    try {
      await registerUser({
        email: values.email,
        username: values.username,
        password: values.password,
        name: values.name.trim() || undefined,
        locale,
      });
      router.push(next);
    } catch (error) {
      if (error instanceof ApiClientError && error.code === "CONFLICT") {
        const field = (error.details as { field?: string } | undefined)?.field;
        if (field === "email") {
          setError("email", { message: t("emailTaken") });
          return;
        }
        if (field === "username") {
          setError("username", { message: t("usernameTaken") });
          return;
        }
      }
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
        <CardTitle className="text-2xl">{t("registerTitle")}</CardTitle>
        <CardDescription>{t("registerSubtitle")}</CardDescription>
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

        <div className="flex items-center gap-3 text-xs uppercase text-muted-foreground">
          <span className="h-px flex-1 bg-border" />
          {t("orRegisterWithEmail")}
          <span className="h-px flex-1 bg-border" />
        </div>

        <form onSubmit={onSubmit} className="space-y-4" noValidate>
          <Input
            label={t("name")}
            autoComplete="name"
            error={errors.name?.message}
            {...register("name")}
          />
          <Input
            label={t("username")}
            autoComplete="username"
            hint={t("usernameRequirements")}
            error={errors.username?.message}
            {...register("username")}
          />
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
            autoComplete="new-password"
            hint={t("passwordRequirements")}
            error={errors.password?.message}
            {...register("password")}
          />
          <Input
            label={t("confirmPassword")}
            type="password"
            autoComplete="new-password"
            error={errors.confirmPassword?.message}
            {...register("confirmPassword")}
          />

          <p className="text-xs text-muted-foreground">
            {t.rich("agreeToTerms", {
              terms: (chunks) => (
                <Link href="/terms" className="underline hover:text-foreground">
                  {chunks}
                </Link>
              ),
              privacy: (chunks) => (
                <Link href="/privacy" className="underline hover:text-foreground">
                  {chunks}
                </Link>
              ),
            })}
          </p>

          <Button type="submit" className="w-full" loading={isSubmitting}>
            {tNav("register")}
          </Button>
        </form>

        <p className="text-center text-sm text-muted-foreground">
          {t("haveAccount")}{" "}
          <Link
            href={`/login?next=${encodeURIComponent(next)}`}
            className="font-medium text-primary hover:underline"
          >
            {tNav("login")}
          </Link>
        </p>
      </CardContent>
    </Card>
  );
}
