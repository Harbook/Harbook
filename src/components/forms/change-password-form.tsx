"use client";

import { useMemo } from "react";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useTranslations } from "next-intl";
import { z } from "zod";
// import {
//   Button,
//   Card,
//   CardContent,
//   CardDescription,
//   CardHeader,
//   CardTitle,
//   Input,
//   Switch,
// } from "@/components/ui";
import { useToast } from "@/hooks/use-toast";
import { ApiClientError, api } from "@/lib/api-client";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../ui/card";
import { Input } from "../ui/input";
import { Button } from "../ui/button";
import { Switch } from "../ui/switch";

interface FormValues {
  currentPassword: string;
  newPassword: string;
  confirmPassword: string;
  revokeOtherSessions: boolean;
}

export function ChangePasswordForm() {
  const t = useTranslations("settings");
  const tAuth = useTranslations("auth");
  const tCommon = useTranslations("common");
  const tRoot = useTranslations();
  const toast = useToast();

  const schema = useMemo(
    () =>
      z
        .object({
          currentPassword: z.string().min(1, tAuth("fieldRequired")).max(128),
          newPassword: z
            .string()
            .min(8, tAuth("passwordRequirements"))
            .max(128)
            .regex(/[a-zA-Z]/, tAuth("passwordRequirements"))
            .regex(/\d/, tAuth("passwordRequirements")),
          confirmPassword: z.string().min(1, tAuth("fieldRequired")),
          revokeOtherSessions: z.boolean(),
        })
        .refine((data) => data.newPassword === data.confirmPassword, {
          path: ["confirmPassword"],
          message: tAuth("passwordsMismatch"),
        })
        .refine((data) => data.newPassword !== data.currentPassword, {
          path: ["newPassword"],
          message: tAuth("passwordRequirements"),
        }),
    [tAuth],
  );

  const {
    register,
    handleSubmit,
    control,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      currentPassword: "",
      newPassword: "",
      confirmPassword: "",
      revokeOtherSessions: true,
    },
  });

  const onSubmit = handleSubmit(async (values) => {
    try {
      await api.post("/users/me/change-password", {
        currentPassword: values.currentPassword,
        newPassword: values.newPassword,
        revokeOtherSessions: values.revokeOtherSessions,
      });
      reset();
      toast.success(t("passwordChanged"));
    } catch (error) {
      toast.error(
        tRoot("errors.generic"),
        error instanceof ApiClientError ? error.message : undefined,
      );
    }
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("changePassword")}</CardTitle>
        <CardDescription>{t("securityDesc")}</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={onSubmit} className="space-y-4" noValidate>
          <Input
            label={tAuth("currentPassword")}
            type="password"
            autoComplete="current-password"
            error={errors.currentPassword?.message}
            {...register("currentPassword")}
          />
          <Input
            label={tAuth("newPassword")}
            type="password"
            autoComplete="new-password"
            hint={tAuth("passwordRequirements")}
            error={errors.newPassword?.message}
            {...register("newPassword")}
          />
          <Input
            label={tAuth("confirmPassword")}
            type="password"
            autoComplete="new-password"
            error={errors.confirmPassword?.message}
            {...register("confirmPassword")}
          />

          <Controller
            control={control}
            name="revokeOtherSessions"
            render={({ field }) => (
              <Switch
                label={t("logoutOtherDevices")}
                description={t("logoutOtherDevicesHint")}
                checked={field.value}
                onCheckedChange={field.onChange}
              />
            )}
          />

          <Button type="submit" loading={isSubmitting}>
            {tCommon("save")}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
