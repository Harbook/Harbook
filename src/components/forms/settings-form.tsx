"use client";

import { useMemo } from "react";
import { useLocale, useTranslations } from "next-intl";
import { useTheme } from "next-themes";
import { usePathname, useRouter } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";
// import {
//   Select,
//   SelectContent,
//   SelectItem,
//   SelectTrigger,
//   SelectValue,
//   Spinner,
// } from "@/components/ui";
import { SettingsSection } from "../settings/settings-section";
import { SettingsRow } from "../settings/settings-row";
import { ErrorState } from "../shared/error-state";
import { useSettings } from "@/hooks/use-settings";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/use-auth";
import { ApiClientError } from "@/lib/api-client";
import { Spinner } from "../ui/spinner";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../ui/select";

export function SettingsForm() {
  const t = useTranslations("settings");
  const tCommon = useTranslations("common");
  const tProfile = useTranslations("profile");
  const tRoot = useTranslations();
  const locale = useLocale();
  const pathname = usePathname();
  const router = useRouter();
  const { setTheme } = useTheme();
  const { refreshUser } = useAuth();
  const toast = useToast();
  const { settings, isLoading, isError, refetch, update, isSaving } = useSettings();

  const timezones = useMemo(() => {
    const supported = (Intl as unknown as { supportedValuesOf?: (key: string) => string[] })
      .supportedValuesOf;
    return supported ? supported("timeZone") : ["UTC"];
  }, []);

  const save = async (patch: Parameters<typeof update>[0], successMessage: string) => {
    try {
      await update(patch);
      toast.success(successMessage);
    } catch (error) {
      toast.error(
        tRoot("errors.generic"),
        error instanceof ApiClientError ? error.message : undefined,
      );
    }
  };

  if (isLoading) {
    return (
      <SettingsSection title={t("preferences")} description={t("preferencesDesc")}>
        <div className="flex justify-center py-8">
          <Spinner size="lg" />
        </div>
      </SettingsSection>
    );
  }

  if (isError || !settings) {
    return (
      <SettingsSection title={t("preferences")} description={t("preferencesDesc")}>
        <ErrorState onRetry={() => void refetch()} />
      </SettingsSection>
    );
  }

  return (
    <SettingsSection
      title={t("preferences")}
      description={t("preferencesDesc")}
      footer={
        isSaving ? (
          <span className="text-xs text-muted-foreground">{tCommon("saving")}</span>
        ) : undefined
      }
    >
      <SettingsRow
        label={tCommon("theme")}
        control={
          <Select
            value={settings.preferences.theme}
            onValueChange={(value) => {
              setTheme(value);
              void save(
                { preferences: { theme: value as "light" | "dark" | "system" } },
                t("saved"),
              );
            }}
          >
            <SelectTrigger aria-label={tCommon("theme")}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="light">{tCommon("light")}</SelectItem>
              <SelectItem value="dark">{tCommon("dark")}</SelectItem>
              <SelectItem value="system">{tCommon("system")}</SelectItem>
            </SelectContent>
          </Select>
        }
      />

      <SettingsRow
        label={tCommon("language")}
        control={
          <Select
            value={settings.locale || locale}
            onValueChange={async (value) => {
              await save({ locale: value }, t("saved"));
              await refreshUser();
              router.replace(pathname, { locale: value });
            }}
          >
            <SelectTrigger aria-label={tCommon("language")}>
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
        }
      />

      <SettingsRow
        label={tProfile("timezone")}
        control={
          <Select
            value={settings.timezone}
            onValueChange={(value) => void save({ timezone: value }, t("saved"))}
          >
            <SelectTrigger aria-label={tProfile("timezone")}>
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
        }
      />
    </SettingsSection>
  );
}
