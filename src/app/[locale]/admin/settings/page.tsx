"use client";

import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { api, ApiClientError } from "@/lib/api-client";
import { Button, Card, CardContent, Input, Skeleton, Switch } from "@/components/ui";
import { PageHeader } from "@/components/shared/page-header";
import { BrandingForm } from "@/components/admin/branding-form";
import { useToast } from "@/hooks/use-toast";

interface PlatformSettings {
  platformFeeBps: number;
  refundWindowDays: number;
  payoutMinimumCents: number;
  defaultGatewayKey: string | null;
  checkoutEnabled: boolean;
  payoutsEnabled: boolean;
  checkoutDisabledMessage: string | null;
  sellerOnboardingEnabled: boolean;
  updatedAt: string | null;
}

export default function AdminSettingsPage() {
  const t = useTranslations("admin");
  const tCommon = useTranslations("common");
  const tErrors = useTranslations("errors");
  const toast = useToast();
  const queryClient = useQueryClient();

  const { data, isLoading, isError } = useQuery({
    queryKey: ["admin", "settings"],
    queryFn: () =>
      api.get<{ settings: PlatformSettings }>("/admin/settings").then((d) => d.settings),
  });

  const [draft, setDraft] = useState<PlatformSettings | null>(null);

  useEffect(() => {
    if (data) setDraft(data);
  }, [data]);

  const mutation = useMutation({
    mutationFn: (values: Partial<PlatformSettings>) => api.patch("/admin/settings", values),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["admin", "settings"] });
      toast.success(t("settingsSaved"));
    },
    onError: (error) => {
      toast.error(t("saveFailed"), error instanceof ApiClientError ? error.message : undefined);
    },
  });

  if (isLoading || !draft) {
    return (
      <div className="space-y-6">
        <PageHeader title={t("settings")} description={t("settingsDesc")} />
        <BrandingForm />
        <Card>
          <CardContent className="p-6">
            <Skeleton className="h-40 w-full" />
          </CardContent>
        </Card>
      </div>
    );
  }

  if (isError) {
    return (
      <div className="space-y-6">
        <PageHeader title={t("settings")} description={t("settingsDesc")} />
        <BrandingForm />
        <Card>
          <CardContent className="p-6 text-sm text-destructive">{tErrors("generic")}</CardContent>
        </Card>
      </div>
    );
  }

  const save = (patch: Partial<PlatformSettings>) => mutation.mutate(patch);

  return (
    <div className="space-y-6">
      <PageHeader title={t("settings")} description={t("settingsDesc")} />

      {/* القسم الجديد: Branding (اسم + شعار + tagline) */}
      <BrandingForm />

      <Card>
        <CardContent className="space-y-4 p-6">
          <h2 className="text-sm font-semibold">{t("marketplaceSettings")}</h2>

          <div className="grid gap-3 sm:grid-cols-3">
            <Input
              label={t("platformFeeBps")}
              type="number"
              min={0}
              max={10000}
              value={draft.platformFeeBps}
              onChange={(event) =>
                setDraft({ ...draft, platformFeeBps: Number(event.target.value) })
              }
              hint={t("platformFeeHint", { percent: (draft.platformFeeBps / 100).toFixed(2) })}
            />
            <Input
              label={t("refundWindowDays")}
              type="number"
              min={0}
              max={365}
              value={draft.refundWindowDays}
              onChange={(event) =>
                setDraft({ ...draft, refundWindowDays: Number(event.target.value) })
              }
            />
            <Input
              label={t("payoutMinimumCents")}
              type="number"
              min={0}
              value={draft.payoutMinimumCents}
              onChange={(event) =>
                setDraft({ ...draft, payoutMinimumCents: Number(event.target.value) })
              }
              hint={t("payoutMinimumHint")}
            />
          </div>

          <div className="flex justify-end">
            <Button
              onClick={() =>
                save({
                  platformFeeBps: draft.platformFeeBps,
                  refundWindowDays: draft.refundWindowDays,
                  payoutMinimumCents: draft.payoutMinimumCents,
                })
              }
              loading={mutation.isPending}
            >
              {tCommon("save")}
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="space-y-4 p-6">
          <h2 className="text-sm font-semibold">{t("featureToggles")}</h2>
          <Switch
            label={t("checkoutEnabled")}
            description={t("checkoutEnabledDesc")}
            checked={draft.checkoutEnabled}
            onCheckedChange={(value) => save({ checkoutEnabled: value })}
          />
          <Switch
            label={t("payoutsEnabled")}
            description={t("payoutsEnabledDesc")}
            checked={draft.payoutsEnabled}
            onCheckedChange={(value) => save({ payoutsEnabled: value })}
          />
          <Switch
            label={t("sellerOnboardingEnabled")}
            description={t("sellerOnboardingDesc")}
            checked={draft.sellerOnboardingEnabled}
            onCheckedChange={(value) => save({ sellerOnboardingEnabled: value })}
          />
        </CardContent>
      </Card>

      {!draft.checkoutEnabled && (
        <Card className="border-[hsl(var(--amber)/0.5)]">
          <CardContent className="space-y-3 p-6">
            <h2 className="text-sm font-semibold">{t("checkoutDisabledMessage")}</h2>
            <textarea
              className="w-full rounded-md border bg-background px-3 py-2 text-sm"
              rows={2}
              value={draft.checkoutDisabledMessage ?? ""}
              onChange={(event) =>
                setDraft({ ...draft, checkoutDisabledMessage: event.target.value })
              }
            />
            <Button
              size="sm"
              onClick={() => save({ checkoutDisabledMessage: draft.checkoutDisabledMessage })}
              loading={mutation.isPending}
            >
              {tCommon("save")}
            </Button>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
