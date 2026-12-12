"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { ChevronLeft, LogOut } from "lucide-react";
import { Link } from "@/i18n/navigation";
// import { Button } from "@/components/ui";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { SettingsSection } from "@/components/settings/settings-section";
import { SettingsRow } from "@/components/settings/settings-row";
import { TwoFactorManager } from "@/components/settings/two-factor-manager";
import { ChangePasswordForm } from "@/components/forms/change-password-form";
import { DeleteAccountForm } from "@/components/forms/delete-account-form";
import { useAuth } from "@/hooks/use-auth";
import { Button } from "@/components/ui/button";

export default function SecuritySettingsPage() {
  const t = useTranslations("settings");
  const tAuth = useTranslations("auth");
  const tCommon = useTranslations("common");
  const { logoutAll } = useAuth();
  const [confirmSessions, setConfirmSessions] = useState(false);

  return (
    <div className="mx-auto w-full max-w-3xl space-y-6">
      <header className="space-y-1">
        <Link
          href="/settings"
          className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
        >
          <ChevronLeft className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
          {t("title")}
        </Link>
        <h1 className="text-2xl font-semibold tracking-tight">{t("security")}</h1>
        <p className="text-sm text-muted-foreground">{t("securityDesc")}</p>
      </header>

      <ChangePasswordForm />
      <TwoFactorManager />

      <SettingsSection title={t("sessions")} description={t("logoutOtherDevicesHint")}>
        <SettingsRow
          label={tAuth("logoutAll")}
          control={
            <Button variant="outline" onClick={() => setConfirmSessions(true)}>
              <LogOut className="me-2 h-4 w-4" aria-hidden="true" />
              {tCommon("confirm")}
            </Button>
          }
        />
      </SettingsSection>

      <DeleteAccountForm />

      <ConfirmDialog
        open={confirmSessions}
        onOpenChange={setConfirmSessions}
        title={tAuth("logoutAll")}
        description={t("logoutOtherDevicesHint")}
        destructive
        onConfirm={() => logoutAll()}
      />
    </div>
  );
}
