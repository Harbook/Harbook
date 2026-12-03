"use client";

import { useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useTranslations } from "next-intl";
import { MailCheck } from "lucide-react";
import { z } from "zod";
import { Link } from "@/i18n/navigation";
// import { Button, Card, CardContent, CardDescription, CardHeader, CardTitle, Input } from "@/components/ui";
import { authErrorKey } from "@/hooks/use-auth";
import { api } from "@/lib/api-client";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../ui/card";
import { Input } from "../ui/input";
import { Button } from "../ui/button";

interface FormValues {
  email: string;
}

export function ForgotPasswordForm() {
  const t = useTranslations("auth");
  const tRoot = useTranslations();
  const [sent, setSent] = useState(false);
  const [rootError, setRootError] = useState<string | null>(null);

  const schema = useMemo(
    () =>
      z.object({
        email: z.string().min(1, t("fieldRequired")).email(t("invalidEmail")),
      }),
    [t],
  );

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { email: "" },
  });

  const onSubmit = handleSubmit(async (values) => {
    setRootError(null);
    try {
      await api.post("/auth/forgot-password", values);
      setSent(true);
    } catch (error) {
      setRootError(tRoot(authErrorKey(error)));
    }
  });

  if (sent) {
    return (
      <Card className="w-full max-w-md">
        <CardContent className="flex flex-col items-center gap-3 p-8 text-center">
          <span className="flex h-12 w-12 items-center justify-center rounded-full bg-success/10 text-success">
            <MailCheck className="h-6 w-6" aria-hidden="true" />
          </span>
          <h2 className="text-lg font-semibold">{t("checkYourEmail")}</h2>
          <p className="text-sm text-muted-foreground">{t("resetLinkSent")}</p>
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
        <CardTitle className="text-2xl">{t("forgotPassword")}</CardTitle>
        <CardDescription>{t("forgotPasswordSubtitle")}</CardDescription>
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
          <Button type="submit" className="w-full" loading={isSubmitting}>
            {t("sendResetLink")}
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
