"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { BadgeCheck, Loader2, RefreshCw, ShieldAlert } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { api, ApiClientError } from "@/lib/api-client";
import { Badge, Button, Card, CardContent } from "@/components/ui";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import type { ConnectStatus } from "@/types/wallet.types";

/**
 * CHANGE (dynamic-gateways): the API also returns the resolved payout provider.
 * Older type definitions may omit it, so the extra fields are declared here as
 * optional instead of forcing a change in the shared types file.
 */
type ConnectStatusWithProvider = ConnectStatus & {
  provider?: {
    key: string;
    name: string;
    logoUrl: string | null;
    mode: string;
    isReady: boolean;
  } | null;
  selectedGatewayKey?: string | null;
};

export interface ConnectCardProps {
  locale: string;
  /**
   * Optional explicit provider. When omitted the server uses the seller's
   * stored choice, then the platform default — no provider is hardcoded.
   */
  gatewayKey?: string;
}

export function ConnectCard({ locale, gatewayKey }: ConnectCardProps) {
  const t = useTranslations("wallet.connect");
  const tErrors = useTranslations("errors");
  const toast = useToast();

  /**
   * CHANGE (dynamic-gateways): shares the cache key with the full connect page
   * and the payouts page, so opening the wallet never triggers a second fetch.
   */
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["wallet", "connect"],
    queryFn: () =>
      api
        .get<{ connect: ConnectStatusWithProvider }>("/wallet/connect/status")
        .then((d) => d.connect),
    staleTime: 60_000,
  });

  const onboard = useMutation({
    mutationFn: () =>
      api.post<{ onboarding: { url: string } }>("/wallet/connect/onboard", {
        locale,
        ...(gatewayKey ? { gatewayKey } : {}),
      }),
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
  const provider = data.provider ?? null;
  // A provider without credentials cannot start onboarding.
  const canOnboard = provider ? provider.isReady : false;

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

        {/* CHANGE (dynamic-gateways): show WHICH provider the seller is wired to.
            The name comes from the PaymentGateway row, never from code. */}
        {provider && (
          <div className="flex flex-wrap items-center gap-2 rounded-md border bg-muted/30 p-3">
            <div className="min-w-0 flex-1">
              <p className="text-[11px] text-muted-foreground">{t("provider")}</p>
              <p className="truncate text-sm font-semibold">{provider.name}</p>
            </div>
            <Badge variant={provider.mode === "LIVE" ? "success" : "warning"}>{provider.mode}</Badge>
            <Badge variant={provider.isReady ? "secondary" : "destructive"}>
              {provider.isReady ? t("ready") : t("notReady")}
            </Badge>
          </div>
        )}

        {!data.connected ? (
          <div className="space-y-3 border-t pt-4">
            <p className="text-sm text-muted-foreground">{t("notConnectedDesc")}</p>
            <Button
              className="w-full"
              onClick={() => onboard.mutate()}
              loading={onboard.isPending}
              disabled={!canOnboard}
            >
              {t("connectNow")}
            </Button>
            {!canOnboard && (
              <p className="text-center text-xs text-[hsl(var(--amber))]">{t("noProvider")}</p>
            )}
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
                  disabled={!canOnboard}
                >
                  {t("continueOnboarding")}
                </Button>
              )}
            </div>
          </div>
        )}

        {/* The full page owns provider selection and switching. */}
        <div className="border-t pt-3 text-center">
          <Link
            href="/wallet/connect"
            className="text-xs font-medium text-primary hover:underline"
          >
            {t("availableProviders")} →
          </Link>
        </div>
      </CardContent>
    </Card>
  );
}