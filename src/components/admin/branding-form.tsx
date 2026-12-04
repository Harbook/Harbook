"use client";

import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { api, ApiClientError } from "@/lib/api-client";
import { Button, Card, CardContent, Input, Skeleton } from "@/components/ui";
import { MediaPicker } from "@/components/shared/media-picker";
import { useToast } from "@/hooks/use-toast";
import type { Branding } from "@/server/branding/branding.service";

export function BrandingForm() {
  const t = useTranslations("admin");
  const tCommon = useTranslations("common");
  const tErrors = useTranslations("errors");
  const toast = useToast();
  const queryClient = useQueryClient();

  const { data, isLoading } = useQuery({
    queryKey: ["admin", "branding"],
    queryFn: () => api.get<{ branding: Branding }>("/admin/branding").then((d) => d.branding),
  });

  const [appName, setAppName] = useState("");
  const [tagline, setTagline] = useState("");
  const [logoUrl, setLogoUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!data) return;
    setAppName(data.appName);
    setTagline(data.tagline);
    setLogoUrl(data.logoUrl);
  }, [data]);

  const save = useMutation({
    mutationFn: () =>
      api.patch("/admin/branding", {
        appName: appName.trim(),
        tagline: tagline.trim(),
        logoUrl: logoUrl ?? "/logo.svg",
      }),
    onSuccess: () => {
      toast.success(tCommon("saved"));
      void queryClient.invalidateQueries({ queryKey: ["admin", "branding"] });
      void queryClient.invalidateQueries({ queryKey: ["branding"] });

      // Notify every open tab so its BrandingProvider re-fetches once.
      // This replaces the old 60-second polling loop.
      if (typeof window !== "undefined") {
        try {
          window.localStorage.setItem("branding-updated-at", new Date().toISOString());
        } catch {
          // Private mode / storage disabled — same-tab update still works.
        }
      }
    },
    onError: (error) =>
      toast.error(tErrors("generic"), error instanceof ApiClientError ? error.message : undefined),
  });

  if (isLoading) {
    return (
      <Card>
        <CardContent className="p-6">
          <Skeleton className="h-48 w-full" />
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardContent className="space-y-5 p-6">
        <div className="grid gap-4 sm:grid-cols-2">
          <Input
            label={t("displayName")}
            value={appName}
            onChange={(event) => setAppName(event.target.value)}
            maxLength={80}
          />
          <Input
            label={t("description")}
            value={tagline}
            onChange={(event) => setTagline(event.target.value)}
            maxLength={160}
          />
        </div>

        <MediaPicker
          kind="IMAGE"
          label={t("logoUrl")}
          aspect="5 / 2"
          value={logoUrl}
          onChange={setLogoUrl}
        />

        <div className="flex justify-end">
          <Button onClick={() => save.mutate()} loading={save.isPending} disabled={!appName.trim()}>
            {tCommon("save")}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
