"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
// import { Button, Input } from "@/components/ui";
import { ConfirmDialog } from "../shared/confirm-dialog";
import { SettingsSection } from "../settings/settings-section";
import { useAuth } from "@/hooks/use-auth";
import { useToast } from "@/hooks/use-toast";
import { ApiClientError, api } from "@/lib/api-client";
import { Input } from "../ui/input";
import { Button } from "../ui/button";

export function DeleteAccountForm() {
  const t = useTranslations("settings");
  const tAuth = useTranslations("auth");
  const tCommon = useTranslations("common");
  const tRoot = useTranslations();
  const { logout } = useAuth();
  const toast = useToast();

  const [password, setPassword] = useState("");
  const [open, setOpen] = useState(false);

  const destroy = async () => {
    try {
      await api.post("/users/me/delete", {
        confirm: true,
        ...(password ? { password } : {}),
      });
      setOpen(false);
      await logout();
    } catch (error) {
      toast.error(
        tRoot("errors.generic"),
        error instanceof ApiClientError ? error.message : undefined,
      );
      throw error;
    }
  };

  return (
    <>
      <SettingsSection title={t("dangerZone")} description={t("deleteAccountDesc")} destructive>
        <Input
          label={tAuth("password")}
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
        />
        <Button variant="destructive" onClick={() => setOpen(true)}>
          {t("deleteAccount")}
        </Button>
      </SettingsSection>

      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title={t("deleteAccount")}
        description={t("deleteAccountDesc")}
        confirmLabel={tCommon("delete")}
        cancelLabel={tCommon("cancel")}
        destructive
        onConfirm={destroy}
      />
    </>
  );
}
