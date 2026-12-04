"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { api, ApiClientError } from "@/lib/api-client";
// import { Skeleton, Switch } from "@/components/ui";
import { useToast } from "@/hooks/use-toast";
// import { SettingsSection } from "@/components/settings/settings-section";
import type { NotificationPreferences } from "@/server/notifications/notification.service";
import { Skeleton } from "../ui/skeleton";
import { Switch } from "../ui/switch";
import { SettingsSection } from "../settings/settings-section";

const CHANNELS = [
  "follow",
  "like",
  "comment",
  "sale",
  "payout_approved",
  "payout_rejected",
  "new_chapter",
  "system",
] as const;

const CHANNEL_LABEL_KEYS: Record<(typeof CHANNELS)[number], string> = {
  follow: "notifications.followers",
  like: "notifications.likes",
  comment: "notifications.comments",
  sale: "notifications.sales",
  payout_approved: "notifications.payoutApproved",
  payout_rejected: "notifications.payoutRejected",
  new_chapter: "notifications.newChapters",
  system: "notifications.system",
};

export function NotificationPreferencesForm() {
  const t = useTranslations("settings");
  const tRoot = useTranslations();
  const toast = useToast();
  const queryClient = useQueryClient();

  const { data, isLoading } = useQuery({
    queryKey: ["notifications", "preferences"],
    queryFn: () =>
      api
        .get<{ preferences: NotificationPreferences }>("/notifications/preferences")
        .then((d) => d.preferences),
  });

  const mutation = useMutation({
    mutationFn: (patch: Partial<NotificationPreferences>) =>
      api.patch("/notifications/preferences", patch),
    onSuccess: () => {
      toast.success(tRoot("settings.saved") ?? "Saved");
      void queryClient.invalidateQueries({ queryKey: ["notifications", "preferences"] });
    },
    onError: (error) => {
      toast.error(
        tRoot("errors.generic"),
        error instanceof ApiClientError ? error.message : undefined,
      );
    },
  });

  const toggle = (key: string, channel: "email" | "inApp", value: boolean) => {
    if (!data) return;
    mutation.mutate({
      channels: {
        [key]: { ...data.channels[key], [channel]: value },
      },
    });
  };

  const toggleMarketing = (value: boolean) => {
    mutation.mutate({ marketingEmails: value });
  };

  return (
    <SettingsSection title={t("notifications")} description={t("notificationsDesc")}>
      {isLoading || !data ? (
        <div className="space-y-3">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-14 w-full" />
          ))}
        </div>
      ) : (
        <div className="space-y-3">
          {CHANNELS.map((key) => {
            const channel = data.channels[key] ?? { email: false, inApp: true };
            return (
              <div key={key} className="rounded-lg border bg-card/40 p-4">
                <p className="mb-2 text-sm font-medium">
                  {tRoot(CHANNEL_LABEL_KEYS[key]) ?? key.replace(/_/g, " ")}
                </p>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Switch
                    label={t("emailNotifications")}
                    checked={channel.email}
                    onCheckedChange={(v) => toggle(key, "email", v)}
                  />
                  <Switch
                    label={t("inAppNotifications")}
                    checked={channel.inApp}
                    onCheckedChange={(v) => toggle(key, "inApp", v)}
                  />
                </div>
              </div>
            );
          })}

          <div className="rounded-lg border border-[hsl(var(--amber)/0.4)] bg-card/40 p-4">
            <Switch
              label={t("marketingEmails")}
              checked={data.marketingEmails}
              onCheckedChange={toggleMarketing}
            />
          </div>
        </div>
      )}
    </SettingsSection>
  );
}
