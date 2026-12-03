"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Download, ShieldCheck, ShieldOff } from "lucide-react";
// import {
//   Badge,
//   Button,
//   Input,
//   Spinner,
// } from "@/components/ui";
import { SettingsSection } from "@/components/settings/settings-section";
import { useAuth } from "@/hooks/use-auth";
import { useToast } from "@/hooks/use-toast";
import { ApiClientError, api } from "@/lib/api-client";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Spinner } from "../ui/spinner";

interface SetupResponse {
  secret: string;
  otpauthUrl: string;
  qrDataUrl: string;
}

interface EnableResponse {
  backupCodes: string[];
}

export function TwoFactorManager() {
  const t = useTranslations("settings");
  const tAuth = useTranslations("auth");
  const tCommon = useTranslations("common");
  const tRoot = useTranslations();
  const { user, refreshUser } = useAuth();
  const toast = useToast();

  const [setup, setSetup] = useState<SetupResponse | null>(null);
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [disabling, setDisabling] = useState(false);
  const [busy, setBusy] = useState(false);
  const [backupCodes, setBackupCodes] = useState<string[] | null>(null);

  const enabled = user?.twoFactorEnabled ?? false;

  const fail = (error: unknown) =>
    toast.error(
      tRoot("errors.generic"),
      error instanceof ApiClientError ? error.message : undefined,
    );

  const startSetup = async () => {
    setBusy(true);
    try {
      setSetup(await api.post<SetupResponse>("/auth/two-factor", { action: "setup" }));
    } catch (error) {
      fail(error);
    } finally {
      setBusy(false);
    }
  };

  const confirmEnable = async () => {
    setBusy(true);
    try {
      const result = await api.post<EnableResponse>("/auth/two-factor", { action: "enable", code });
      setBackupCodes(result.backupCodes);
      setSetup(null);
      setCode("");
      await refreshUser();
      toast.success(t("twoFactor"), tCommon("enabled"));
    } catch (error) {
      fail(error);
    } finally {
      setBusy(false);
    }
  };

  const confirmDisable = async () => {
    setBusy(true);
    try {
      await api.post("/auth/two-factor", { action: "disable", password });
      setPassword("");
      setDisabling(false);
      setBackupCodes(null);
      await refreshUser();
      toast.success(t("twoFactor"), tCommon("disabled"));
    } catch (error) {
      fail(error);
    } finally {
      setBusy(false);
    }
  };

  const downloadCodes = () => {
    if (!backupCodes) return;
    const blob = new Blob([backupCodes.join("\n")], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "backup-codes.txt";
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <SettingsSection
      title={t("twoFactor")}
      description={t("twoFactorDesc")}
      footer={
        enabled ? (
          <Badge variant="success">
            <ShieldCheck className="me-1 h-3 w-3" aria-hidden="true" />
            {tCommon("enabled")}
          </Badge>
        ) : (
          <Badge variant="secondary">
            <ShieldOff className="me-1 h-3 w-3" aria-hidden="true" />
            {tCommon("disabled")}
          </Badge>
        )
      }
    >
      {backupCodes && (
        <div className="space-y-3 rounded-lg border bg-muted/40 p-4">
          <div className="space-y-1">
            <p className="text-sm font-medium">{t("backupCodes")}</p>
            <p className="text-xs text-muted-foreground">{t("backupCodesHint")}</p>
          </div>
          <ul className="grid grid-cols-2 gap-2 font-mono text-sm">
            {backupCodes.map((value) => (
              <li key={value} className="rounded border bg-background px-2 py-1 text-center">
                {value}
              </li>
            ))}
          </ul>
          <Button variant="outline" size="sm" onClick={downloadCodes}>
            <Download className="me-2 h-4 w-4" aria-hidden="true" />
            {tCommon("download")}
          </Button>
        </div>
      )}

      {!enabled && !setup && (
        <Button onClick={() => void startSetup()} loading={busy}>
          {t("setup")}
        </Button>
      )}

      {!enabled && setup && (
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">{t("scanQr")}</p>
          <div className="flex flex-col items-start gap-4 sm:flex-row sm:items-center">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={setup.qrDataUrl}
              alt={t("scanQr")}
              width={180}
              height={180}
              className="rounded-lg border bg-background p-2"
            />
            <code className="break-all rounded bg-muted px-3 py-2 font-mono text-xs">
              {setup.secret}
            </code>
          </div>

          <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <div className="flex-1">
              <Input
                label={tAuth("twoFactorCode")}
                inputMode="numeric"
                autoComplete="one-time-code"
                placeholder="000000"
                value={code}
                onChange={(event) => setCode(event.target.value)}
              />
            </div>
            <Button onClick={() => void confirmEnable()} loading={busy} disabled={code.length < 6}>
              {t("enable")}
            </Button>
            <Button variant="ghost" onClick={() => setSetup(null)} disabled={busy}>
              {tCommon("cancel")}
            </Button>
          </div>
        </div>
      )}

      {enabled && !disabling && (
        <Button variant="outline" onClick={() => setDisabling(true)}>
          {t("disable")}
        </Button>
      )}

      {enabled && disabling && (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <div className="flex-1">
            <Input
              label={tAuth("password")}
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
          </div>
          <Button
            variant="destructive"
            onClick={() => void confirmDisable()}
            loading={busy}
            disabled={password.length === 0}
          >
            {t("disable")}
          </Button>
          <Button variant="ghost" onClick={() => setDisabling(false)} disabled={busy}>
            {tCommon("cancel")}
          </Button>
        </div>
      )}

      {busy && !setup && !disabling && <Spinner className="mt-2" />}
    </SettingsSection>
  );
}
