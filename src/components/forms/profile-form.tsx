"use client";

import { useEffect, useMemo, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useLocale, useTranslations } from "next-intl";
import { z } from "zod";
import { Link, usePathname, useRouter } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";
import { useAuth } from "@/hooks/use-auth";
import { useToast } from "@/hooks/use-toast";
import { ApiClientError, api } from "@/lib/api-client";
import { BIO_MAX_LENGTH, USERNAME_REGEX } from "@/config/constants";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../ui/card";
import { Textarea } from "../ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../ui/select";
import { MediaPicker } from "../shared/media-picker";

interface FormValues {
  name: string;
  username: string;
  bio: string;
  locale: string;
  timezone: string;
}

interface ProfileResponse {
  user: {
    name: string | null;
    username: string;
    bio: string | null;
    locale: string;
    timezone: string;
    avatarUrl: string | null;
    coverUrl: string | null;
  };
}

type ImageField = "avatarUrl" | "coverUrl";

export function ProfileForm() {
  const t = useTranslations("profile");
  const tAuth = useTranslations("auth");
  const tCommon = useTranslations("common");
  const tRoot = useTranslations();
  const currentLocale = useLocale();
  const router = useRouter();
  const pathname = usePathname();
  const { user, refreshUser } = useAuth();
  const toast = useToast();

  const [avatarUrl, setAvatarUrl] = useState<string | null>(user?.avatarUrl ?? null);
  const [coverUrl, setCoverUrl] = useState<string | null>(null);

  const timezones = useMemo(() => {
    const supported = (Intl as unknown as { supportedValuesOf?: (key: string) => string[] })
      .supportedValuesOf;
    return supported ? supported("timeZone") : ["UTC"];
  }, []);

  const schema = useMemo(
    () =>
      z.object({
        name: z.string().trim().max(100),
        username: z
          .string()
          .trim()
          .toLowerCase()
          .min(3, tAuth("usernameRequirements"))
          .max(30)
          .regex(USERNAME_REGEX, tAuth("usernameRequirements")),
        bio: z.string().trim().max(BIO_MAX_LENGTH, t("bioHint")),
        locale: z.string(),
        timezone: z.string().min(1),
      }),
    [t, tAuth],
  );

  const {
    register,
    handleSubmit,
    control,
    reset,
    watch,
    setError,
    formState: { errors, isSubmitting, isDirty },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      name: user?.name ?? "",
      username: user?.username ?? "",
      bio: "",
      locale: user?.locale ?? currentLocale,
      timezone: "UTC",
    },
  });

  const watchedUsername = watch("username");
  const publicUsername = watchedUsername || user?.username || "";

  // Load the full profile (bio, timezone and cover live on /users/me, not /auth/me).
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const data = await api.get<ProfileResponse>("/users/me");
        if (cancelled) return;
        setAvatarUrl(data.user.avatarUrl ?? null);
        setCoverUrl(data.user.coverUrl ?? null);
        reset({
          name: data.user.name ?? "",
          username: data.user.username,
          bio: data.user.bio ?? "",
          locale: data.user.locale,
          timezone: data.user.timezone,
        });
      } catch {
        // Defaults remain; the author can still edit the form.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [reset]);

  const onSubmit = handleSubmit(async (values) => {
    try {
      await api.patch<ProfileResponse>("/users/me", {
        name: values.name.trim() || null,
        username: values.username,
        bio: values.bio.trim() || null,
        locale: values.locale,
        timezone: values.timezone,
      });
      await refreshUser();
      // Server-rendered profile pages must pick up the new values.
      router.refresh();
      toast.success(t("updated"));

      if (values.locale !== currentLocale) {
        router.replace(pathname, { locale: values.locale });
      }
    } catch (error) {
      if (error instanceof ApiClientError && error.code === "CONFLICT") {
        setError("username", { message: tAuth("usernameTaken") });
        return;
      }
      toast.error(
        tRoot("errors.generic"),
        error instanceof ApiClientError ? error.message : undefined,
      );
    }
  });

  /**
   * Images are persisted immediately after selection, and rolled back locally
   * if the request fails so the preview never lies about what is saved.
   */
  const saveImage = async (field: ImageField, url: string | null) => {
    const previous = field === "avatarUrl" ? avatarUrl : coverUrl;
    const apply = field === "avatarUrl" ? setAvatarUrl : setCoverUrl;

    apply(url);
    try {
      await api.patch("/users/me", { [field]: url });
      await refreshUser();
      router.refresh();
      toast.success(t("updated"));
    } catch (error) {
      apply(previous);
      toast.error(
        tRoot("errors.generic"),
        error instanceof ApiClientError ? error.message : undefined,
      );
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("title")}</CardTitle>
        <CardDescription>{t("subtitle")}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        <p className="text-xs text-muted-foreground">{t("imagesSavedInstantly")}</p>

        <MediaPicker
          kind="COVER"
          label={t("coverImage")}
          hint={t("coverHint")}
          aspect="3 / 1"
          value={coverUrl}
          onChange={(url) => void saveImage("coverUrl", url)}
        />

        <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
          <MediaPicker
            kind="AVATAR"
            label={t("avatar")}
            hint={t("avatarHint")}
            aspect="1 / 1"
            value={avatarUrl}
            onChange={(url) => void saveImage("avatarUrl", url)}
            className="w-full max-w-[200px]"
          />
          {publicUsername && (
            <div className="flex items-end sm:pb-1">
              <Link
                href={`/authors/${publicUsername}`}
                className="text-xs font-medium text-primary hover:underline"
              >
                {t("viewPublic")}
              </Link>
            </div>
          )}
        </div>

        <form onSubmit={onSubmit} className="space-y-4" noValidate>
          <Input label={t("displayName")} error={errors.name?.message} {...register("name")} />
          <Input
            label={t("username")}
            hint={tAuth("usernameRequirements")}
            error={errors.username?.message}
            {...register("username")}
          />
          <Textarea
            label={t("bio")}
            hint={t("bioHint")}
            rows={4}
            error={errors.bio?.message}
            {...register("bio")}
          />

          <Controller
            control={control}
            name="locale"
            render={({ field }) => (
              <Select value={field.value} onValueChange={field.onChange}>
                <SelectTrigger label={t("language")}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {routing.locales.map((code) => (
                    <SelectItem key={code} value={code}>
                      {tRoot(`locales.${code}`)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          />

          <Controller
            control={control}
            name="timezone"
            render={({ field }) => (
              <Select value={field.value} onValueChange={field.onChange}>
                <SelectTrigger label={t("timezone")}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {timezones.map((zone) => (
                    <SelectItem key={zone} value={zone}>
                      {zone}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          />

          <div className="flex flex-wrap items-center gap-2">
            <Button type="submit" loading={isSubmitting} disabled={!isDirty}>
              {tCommon("save")}
            </Button>
            <Button asChild variant="outline">
              <Link href="/profile">{tCommon("cancel")}</Link>
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
