"use client";

import { useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useTranslations } from "next-intl";
import { useSearchParams } from "next/navigation";
import { ShieldCheck } from "lucide-react";
import { z } from "zod";
import { Link } from "@/i18n/navigation";
// import { Button, Card, CardContent, CardDescription, CardHeader, CardTitle, Input } from "@/components/ui";
import { authErrorKey } from "@/hooks/use-auth";
import { ApiClientError, api } from "@/lib/api-client";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../ui/card";
import { Input } from "../ui/input";
import { Button } from "../ui/button";

interface FormValues {
  password: string;
  confirmPassword: string;
}

export function ResetPasswordForm() {
  const t = useTranslations("auth");
  const tRoot = useTranslations();
  const searchParams = useSearchParams();
  const token = searchParams.get("token");

  const [done, setDone] = useState(false);
  const [rootError, setRootError] = useState<string | null>(null);
  const [errorDetail, setErrorDetail] = useState<string | null>(null);

  const schema = useMemo(
    () =>
      z
        .object({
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
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { password: "", confirmPassword: "" },
  });

  if (!token) {
    return (
      <Card className="w-full max-w-md">
        <CardHeader className="text-center">
          <CardTitle className="text-2xl">{t("resetPassword")}</CardTitle>
          <CardDescription>{tRoot("errors.generic")}</CardDescription>
        </CardHeader>
        <CardContent className="text-center">
          <Link
            href="/forgot-password"
            className="text-sm font-medium text-primary hover:underline"
          >
            {t("sendResetLink")}
          </Link>
        </CardContent>
      </Card>
    );
  }

  const onSubmit = handleSubmit(async (values) => {
    setRootError(null);
    setErrorDetail(null);
    try {
      await api.post("/auth/reset-password", { token, password: values.password });
      setDone(true);
    } catch (error) {
      setRootError(tRoot(authErrorKey(error)));
      // Token problems carry a precise server message (localized in a later i18n pass).
      if (error instanceof ApiClientError && error.code === "BAD_REQUEST") {
        setErrorDetail(error.message);
      }
    }
  });

  if (done) {
    return (
      <Card className="w-full max-w-md">
        <CardContent className="flex flex-col items-center gap-3 p-8 text-center">
          <span className="flex h-12 w-12 items-center justify-center rounded-full bg-success/10 text-success">
            <ShieldCheck className="h-6 w-6" aria-hidden="true" />
          </span>
          <h2 className="text-lg font-semibold">{t("resetPassword")}</h2>
          <p className="text-sm text-muted-foreground">{t("resetSuccess")}</p>
          <Link href="/login" className="mt-2 text-sm font-medium text-primary hover:underline">
            {t("backToLogin")}
          </Link>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="w-full max-w-md">
      <CardHeader className="text-center">
        <CardTitle className="text-2xl">{t("resetPassword")}</CardTitle>
        <CardDescription>{t("resetPasswordSubtitle")}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {rootError && (
          <div
            role="alert"
            className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive"
          >
            <p>{rootError}</p>
            {errorDetail && <p className="mt-1 text-xs opacity-80">{errorDetail}</p>}
          </div>
        )}

        <form onSubmit={onSubmit} className="space-y-4" noValidate>
          <Input
            label={t("newPassword")}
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
          <Button type="submit" className="w-full" loading={isSubmitting}>
            {t("resetPassword")}
          </Button>
        </form>

        <p className="text-center text-sm">
          <Link href="/login" className="font-medium text-primary hover:underline">
            {t("backToLogin")}
          </Link>
        </p>
      </CardContent>
    </Card>
  );
}
