"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { BadgeCheck, Loader2, RefreshCw, ShieldAlert } from "lucide-react";
import { api, ApiClientError } from "@/lib/api-client";
import { Badge, Button, Card, CardContent } from "@/components/ui";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import type { ConnectStatus } from "@/types/wallet.types";

export interface ConnectCardProps {
  locale: string;
}

export function ConnectCard({ locale }: ConnectCardProps) {
  const t = useTranslations("wallet.connect");
  const tErrors = useTranslations("errors");
  const toast = useToast();
  const queryClient = useQueryClient();

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["wallet", "connect-status"],
    queryFn: () => api.get<{ connect: ConnectStatus }>("/stripe/connect/status").then((d) => d.connect),
  });

  const onboard = useMutation({
    mutationFn: () =>
      api.post<{ onboarding: { url: string } }>("/stripe/connect/onboard", { locale }),
    onSuccess: ({ onboarding }) => window.location.assign(onboarding.url),
    onError: (error) =>
      toast.error(t("onboardFailed"), error instanceof ApiClientError ? error.message : undefined),
  });

  if (isLoading) {
    return (
      <Card>
        <CardContent className="flex items-center justify-center gap-2 p-6 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          {t("loading")}
        </CardContent>
      </Card>
    );
  }

  if (isError || !data) {
    return (
      <Card>
        <CardContent className="flex flex-col items-center gap-2 p-6 text-center">
          <ShieldAlert className="h-6 w-6 text-destructive" aria-hidden="true" />
          <p className="text-sm text-muted-foreground">{t("loadFailed")}</p>
          <Button variant="outline" size="sm" onClick={() => void refetch()}>
            <RefreshCw className="me-1.5 h-3.5 w-3.5" aria-hidden="true" />
            {tErrors("retry")}
          </Button>
        </CardContent>
      </Card>
    );
  }

  const active = data.status === "ACTIVE" && data.payoutsEnabled;
  const statusVariant = active
    ? "success"
    : data.status === "PENDING"
      ? "warning"
      : data.status === "RESTRICTED"
        ? "destructive"
        : "secondary";

  return (
    <Card className={cn("ink-card grain overflow-hidden", active && "border-[hsl(var(--teal)/0.5)]")}>
      <div className={cn("h-1.5", active ? "bg-[hsl(var(--teal))]" : "bg-muted")} />
      <CardContent className="space-y-4 p-6">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <span
              className={cn(
                "flex h-10 w-10 shrink-0 items-center justify-center rounded-xl",
                active ? "bg-[hsl(var(--teal)/0.14)]" : "bg-secondary",
              )}
            >
              <BadgeCheck
                className={cn("h-5 w-5", active ? "teal-text" : "text-muted-foreground")}
                aria-hidden="true"
              />
            </span>
            <div className="min-w-0">
              <p className="font-semibold">{t("title")}</p>
              <p className="text-xs text-muted-foreground">{t("description")}</p>
            </div>
          </div>
          <Badge variant={statusVariant as "success" | "warning" | "destructive" | "secondary"}>
            {t(`status.${data.status}`)}
          </Badge>
        </div>

        {!data.connected ? (
          <div className="space-y-3 border-t pt-4">
            <p className="text-sm text-muted-foreground">{t("notConnectedDesc")}</p>
            <Button
              className="w-full"
              onClick={() => onboard.mutate()}
              loading={onboard.isPending}
            >
              {t("connectNow")}
            </Button>
          </div>
        ) : (
          <div className="space-y-3 border-t pt-4">
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="rounded-md bg-muted/40 p-3">
                <p className="text-muted-foreground">{t("accountId")}</p>
                <p className="mt-1 font-mono">{data.accountId?.slice(0, 16)}…</p>
              </div>
              <div className="rounded-md bg-muted/40 p-3">
                <p className="text-muted-foreground">{t("payoutsEnabled")}</p>
                <p className="mt-1 font-semibold">
                  {data.payoutsEnabled ? t("yes") : t("no")}
                </p>
              </div>
            </div>

            {data.disabledReason && (
              <div className="rounded-md bg-destructive/10 p-3 text-xs text-destructive">
                {data.disabledReason}
              </div>
            )}

            <div className="flex gap-2">
              <Button
                variant="outline"
                size="sm"
                className="flex-1"
                onClick={() => void refetch()}
                disabled={isLoading}
              >
                <RefreshCw className="me-1.5 h-3.5 w-3.5" aria-hidden="true" />
                {t("refreshStatus")}
              </Button>
              {!active && (
                <Button
                  size="sm"
                  className="flex-1"
                  onClick={() => onboard.mutate()}
                  loading={onboard.isPending}
                >
                  {t("continueOnboarding")}
                </Button>
              )}
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}