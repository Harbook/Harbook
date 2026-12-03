"use client";

import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { Bot, RefreshCw, Save, Shield, Zap } from "lucide-react";
import { api, ApiClientError } from "@/lib/api-client";
// import { Button, Card, CardContent, Input, Switch, Textarea } from "@/components/ui";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Card, CardContent } from "@/components/ui/card";
import { MediaPicker } from "@/components/shared/media-picker";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";

interface BotConfig {
  name: string;
  avatarUrl: string;
  enabled: boolean;
  autoReviewEnabled: boolean;
  autoMergeEnabled: boolean;
  securityScanEnabled: boolean;
  coverageThreshold: number;
  maxPrSize: number;
  welcomeMessage: string;
  reviewTemplate: string;
  updatedAt: string | null;
}

export function BotConfigPanel() {
  const t = useTranslations("admin.bot");
  const tCommon = useTranslations("common");
  const toast = useToast();
  const queryClient = useQueryClient();

  const { data, isLoading } = useQuery({
    queryKey: ["admin", "bot", "config"],
    queryFn: () => api.get<{ config: BotConfig }>("/admin/bot/config").then((d) => d.config),
  });

  const [draft, setDraft] = useState<BotConfig | null>(null);

  useEffect(() => {
    if (data) setDraft(data);
  }, [data]);

  const save = useMutation({
    mutationFn: (values: Partial<BotConfig>) => api.patch("/admin/bot/config", values),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["admin", "bot"] });
      toast.success(t("saved"));
    },
    onError: (error) =>
      toast.error(tErrors("generic"), error instanceof ApiClientError ? error.message : undefined),
  });

  const tErrors = useTranslations("errors");

  if (isLoading || !draft) {
    return (
      <Card>
        <CardContent className="p-6">
          <div className="animate-pulse space-y-4">
            <div className="h-8 w-1/3 rounded bg-muted" />
            <div className="h-32 w-full rounded bg-muted" />
          </div>
        </CardContent>
      </Card>
    );
  }

  const set = <K extends keyof BotConfig>(key: K, value: BotConfig[K]) =>
    setDraft((prev) => (prev ? { ...prev, [key]: value } : prev));

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center gap-3">
        <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-[hsl(var(--ink)/0.12)]">
          <Bot className="ink-text h-6 w-6" aria-hidden="true" />
        </span>
        <div>
          <h2 className="text-xl font-bold tracking-tight">{t("title")}</h2>
          <p className="text-sm text-muted-foreground">{t("subtitle")}</p>
        </div>
      </div>

      {/* Identity Section */}
      <Card>
        <CardContent className="space-y-4 p-6">
          <h3 className="flex items-center gap-2 text-sm font-semibold">
            <Bot className="h-4 w-4" aria-hidden="true" />
            {t("identity")}
          </h3>

          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              label={t("botName")}
              value={draft.name}
              onChange={(e) => set("name", e.target.value)}
              maxLength={50}
            />
            <div className="space-y-2">
              <label className="text-sm font-medium">{t("avatar")}</label>
              <MediaPicker
                kind="AVATAR"
                label=""
                aspect="1 / 1"
                value={draft.avatarUrl}
                onChange={(url) => set("avatarUrl", url ?? "/logo.svg")}
              />
            </div>
          </div>

          <Switch
            label={t("enabled")}
            description={t("enabledDesc")}
            checked={draft.enabled}
            onCheckedChange={(v) => set("enabled", v)}
          />
        </CardContent>
      </Card>

      {/* Automation Section */}
      <Card>
        <CardContent className="space-y-4 p-6">
          <h3 className="flex items-center gap-2 text-sm font-semibold">
            <Zap className="amber-text h-4 w-4" aria-hidden="true" />
            {t("automation")}
          </h3>

          <Switch
            label={t("autoReview")}
            description={t("autoReviewDesc")}
            checked={draft.autoReviewEnabled}
            onCheckedChange={(v) => set("autoReviewEnabled", v)}
          />

          <Switch
            label={t("autoMerge")}
            description={t("autoMergeDesc")}
            checked={draft.autoMergeEnabled}
            onCheckedChange={(v) => set("autoMergeEnabled", v)}
          />

          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              label={t("coverageThreshold")}
              type="number"
              min={0}
              max={100}
              value={draft.coverageThreshold}
              onChange={(e) => set("coverageThreshold", Number(e.target.value))}
              hint={t("coverageHint")}
            />
            <Input
              label={t("maxPrSize")}
              type="number"
              min={1}
              max={10000}
              value={draft.maxPrSize}
              onChange={(e) => set("maxPrSize", Number(e.target.value))}
              hint={t("maxPrSizeHint")}
            />
          </div>
        </CardContent>
      </Card>

      {/* Security Section */}
      <Card>
        <CardContent className="space-y-4 p-6">
          <h3 className="flex items-center gap-2 text-sm font-semibold">
            <Shield className="teal-text h-4 w-4" aria-hidden="true" />
            {t("security")}
          </h3>

          <Switch
            label={t("securityScan")}
            description={t("securityScanDesc")}
            checked={draft.securityScanEnabled}
            onCheckedChange={(v) => set("securityScanEnabled", v)}
          />
        </CardContent>
      </Card>

      {/* Messages Section */}
      <Card>
        <CardContent className="space-y-4 p-6">
          <h3 className="text-sm font-semibold">{t("messages")}</h3>

          <Textarea
            label={t("welcomeMessage")}
            rows={2}
            value={draft.welcomeMessage}
            onChange={(e) => set("welcomeMessage", e.target.value)}
            maxLength={500}
          />

          <Textarea
            label={t("reviewTemplate")}
            rows={4}
            value={draft.reviewTemplate}
            onChange={(e) => set("reviewTemplate", e.target.value)}
            maxLength={2000}
            hint={t("templateHint")}
          />
        </CardContent>
      </Card>

      {/* Save Button */}
      <div className="flex justify-end">
        <Button
          onClick={() => save.mutate(draft)}
          loading={save.isPending}
          disabled={!draft.enabled && draft.autoReviewEnabled}
        >
          <Save className="me-2 h-4 w-4" aria-hidden="true" />
          {tCommon("save")}
        </Button>
      </div>
    </div>
  );
}
