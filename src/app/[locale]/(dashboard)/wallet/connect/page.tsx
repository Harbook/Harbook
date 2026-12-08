"use client";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import {
  BadgeCheck,
  ChevronLeft,
  ExternalLink,
  Landmark,
  Loader2,
  RefreshCw,
  ShieldAlert,
} from "lucide-react";
import { Link } from "@/i18n/navigation";
import { api, ApiClientError } from "@/lib/api-client";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { PageHeader } from "@/components/shared/page-header";
import { ErrorState } from "@/components/shared/error-state";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

interface PayoutProviderInfo {
  key: string;
  name: string;
  logoUrl: string | null;
  mode: string;
  isDefault: boolean;
}

interface ConnectStatus {
  connected: boolean;
  accountId: string | null;
  status: string;
  payoutsEnabled: boolean;
  chargesEnabled: boolean;
  defaultCurrencyCode: string;
  disabledReason: string | null;
  provider: PayoutProviderInfo | null;
}

interface ProviderRow {
  key: string;
  name: string;
  logoUrl: string | null;
  description: string | null;
  mode: string;
  isDefault: boolean;
  isReady: boolean;
  currencies: string[];
}

const COUNTRIES = [
  "US",
  "CA",
  "GB",
  "IE",
  "DE",
  "FR",
  "ES",
  "IT",
  "NL",
  "BE",
  "PT",
  "SE",
  "NO",
  "DK",
  "FI",
  "AU",
  "NZ",
  "SG",
  "HK",
  "JP",
  "AE",
  "SA",
  "EG",
  "MA",
  "TN",
  "JO",
  "KW",
  "QA",
  "BH",
  "OM",
  "IN",
  "BR",
  "MX",
  "ZA",
  "NG",
  "KE",
  "TR",
  "PL",
  "CZ",
  "RO",
  "GR",
  "CH",
  "AT",
];

function ConnectInner() {
  const t = useTranslations("wallet");
  const tCommon = useTranslations("common");
  const toast = useToast();
  const queryClient = useQueryClient();
  const searchParams = useSearchParams();
  const [country, setCountry] = useState("US");

  const returned = searchParams.get("return") === "1";
  const refreshed = searchParams.get("refresh") === "1";

  const status = useQuery({
    queryKey: ["wallet", "connect"],
    queryFn: () =>
      api.get<{ connect: ConnectStatus }>("/wallet/connect/status").then((d) => d.connect),
    refetchInterval: returned || refreshed ? 5_000 : false,
  });

  const providers = useQuery({
    queryKey: ["wallet", "payout-providers"],
    queryFn: () =>
      api.get<{ providers: ProviderRow[]; payoutsEnabled: boolean }>("/wallet/payout-providers"),
    staleTime: 60_000,
  });

  useEffect(() => {
    if (returned) toast.success(t("connect.returnSuccess"));
    if (refreshed) toast.info(t("connect.returnPending"));
  }, [returned, refreshed, toast, t]);

  const onboard = useMutation({
    mutationFn: () =>
      api.post<{ onboarding: { url: string } }>("/wallet/connect/onboard", { country }),
    onSuccess: ({ onboarding }) => window.location.assign(onboarding.url),
    onError: (error) =>
      toast.error(t("connect.failed"), error instanceof ApiClientError ? error.message : undefined),
  });

  const refresh = useMutation({
    mutationFn: () => api.get<{ connect: ConnectStatus }>("/wallet/connect/status"),
    onSuccess: ({ connect }) => queryClient.setQueryData(["wallet", "connect"], connect),
  });

  if (status.isLoading) {
    return (
      <div className="flex justify-center py-20">
        <Spinner size="lg" />
      </div>
    );
  }
  if (status.isError || !status.data) return <ErrorState onRetry={() => void status.refetch()} />;

  const connect = status.data;
  const active = connect.status === "ACTIVE" && connect.payoutsEnabled;
  const providerRows = providers.data?.providers ?? [];
  const payoutsEnabled = providers.data?.payoutsEnabled ?? true;

  const statusVariant =
    connect.status === "ACTIVE"
      ? "success"
      : connect.status === "RESTRICTED"
        ? "destructive"
        : connect.status === "PENDING"
          ? "warning"
          : "secondary";

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <Link
        href="/wallet"
        className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ChevronLeft className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
        {t("wallet")}
      </Link>

      <PageHeader title={t("connect.title")} description={t("connect.subtitle")} />

      {!payoutsEnabled && (
        <div className="flex items-start gap-2 rounded-lg border border-[hsl(var(--amber)/0.4)] bg-[hsl(var(--amber)/0.08)] p-4 text-sm">
          <ShieldAlert className="amber-text mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{t("connect.payoutsFrozen")}</span>
        </div>
      )}

      <Card className="ink-card grain overflow-hidden">
        <div
          className={cn(
            "h-1.5",
            active
              ? "bg-[hsl(var(--teal))]"
              : "bg-gradient-to-r from-[hsl(var(--ink))] via-[hsl(var(--amber))] to-[hsl(var(--teal))]",
          )}
        />
        <CardContent className="space-y-5 p-6 sm:p-8">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <span
                className={cn(
                  "flex h-12 w-12 items-center justify-center rounded-xl",
                  active ? "bg-[hsl(var(--teal)/0.16)]" : "bg-secondary",
                )}
              >
                {active ? (
                  <BadgeCheck className="teal-text h-6 w-6" aria-hidden="true" />
                ) : (
                  <Landmark className="ink-text h-6 w-6" aria-hidden="true" />
                )}
              </span>
              <div className="min-w-0">
                <p className="text-sm font-semibold">{t(`connect.status.${connect.status}`)}</p>
                <p className="truncate text-xs text-muted-foreground">
                  {connect.accountId ?? t("connect.notConnected")}
                </p>
              </div>
            </div>
            <Badge variant={statusVariant}>{connect.status}</Badge>
          </div>

          {connect.provider && (
            <div className="flex flex-wrap items-center gap-3 rounded-lg border bg-muted/30 p-4">
              {connect.provider.logoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={connect.provider.logoUrl}
                  alt=""
                  className="h-8 w-8 rounded object-contain"
                />
              ) : (
                <span className="flex h-8 w-8 items-center justify-center rounded bg-secondary">
                  <Landmark className="h-4 w-4" aria-hidden="true" />
                </span>
              )}
              <div className="min-w-0 flex-1">
                <p className="text-xs text-muted-foreground">{t("connect.provider")}</p>
                <p className="truncate text-sm font-semibold">{connect.provider.name}</p>
              </div>
              <Badge variant={connect.provider.mode === "LIVE" ? "success" : "warning"}>
                {connect.provider.mode}
              </Badge>
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-lg border bg-muted/30 p-4">
              <p className="text-xs text-muted-foreground">{t("connect.payoutsEnabled")}</p>
              <p
                className={cn(
                  "mt-1 text-sm font-semibold",
                  connect.payoutsEnabled ? "teal-text" : "text-muted-foreground",
                )}
              >
                {connect.payoutsEnabled ? tCommon("enabled") : tCommon("disabled")}
              </p>
            </div>
            <div className="rounded-lg border bg-muted/30 p-4">
              <p className="text-xs text-muted-foreground">{t("connect.chargesEnabled")}</p>
              <p
                className={cn(
                  "mt-1 text-sm font-semibold",
                  connect.chargesEnabled ? "teal-text" : "text-muted-foreground",
                )}
              >
                {connect.chargesEnabled ? tCommon("enabled") : tCommon("disabled")}
              </p>
            </div>
          </div>

          {connect.disabledReason && (
            <div className="flex items-start gap-2 rounded-lg bg-destructive/10 p-3 text-xs text-destructive">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{connect.disabledReason}</span>
            </div>
          )}

          {!active && (
            <div className="space-y-3 border-t pt-5">
              <Select value={country} onValueChange={setCountry}>
                <SelectTrigger label={t("connect.country")}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {COUNTRIES.map((code) => (
                    <SelectItem key={code} value={code}>
                      {code}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Button
                className="w-full"
                size="lg"
                onClick={() => onboard.mutate()}
                loading={onboard.isPending}
                disabled={!connect.provider}
              >
                {onboard.isPending ? (
                  <Loader2 className="me-2 h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <ExternalLink className="me-2 h-4 w-4" aria-hidden="true" />
                )}
                {connect.connected ? t("connect.continue") : t("connect.start")}
              </Button>

              {!connect.provider && (
                <p className="text-center text-xs text-[hsl(var(--amber))]">
                  {t("connect.noProvider")}
                </p>
              )}

              <p className="text-center text-[11px] leading-5 text-muted-foreground">
                {t("connect.kycNote")}
              </p>
            </div>
          )}

          {active && (
            <div className="flex flex-wrap gap-2 border-t pt-5">
              <Link
                href="/wallet/payouts"
                className="inline-flex h-10 flex-1 items-center justify-center rounded-lg bg-primary px-5 text-sm font-semibold text-primary-foreground"
              >
                {t("requestPayout")}
              </Link>
              <Button
                variant="outline"
                onClick={() => refresh.mutate()}
                loading={refresh.isPending}
              >
                <RefreshCw className="me-2 h-4 w-4" aria-hidden="true" />
                {t("connect.refresh")}
              </Button>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Payout provider catalogue: everything the admin has enabled. */}
      {providerRows.length > 0 && (
        <Card>
          <CardContent className="space-y-3 p-6">
            <h3 className="text-sm font-semibold">{t("connect.availableProviders")}</h3>
            <p className="text-xs text-muted-foreground">{t("connect.availableProvidersDesc")}</p>
            <ul className="divide-y rounded-lg border">
              {providerRows.map((provider) => (
                <li key={provider.key} className="flex flex-wrap items-center gap-3 p-3">
                  {provider.logoUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={provider.logoUrl} alt="" className="h-7 w-7 rounded object-contain" />
                  ) : (
                    <span className="flex h-7 w-7 items-center justify-center rounded bg-secondary">
                      <Landmark className="h-3.5 w-3.5" aria-hidden="true" />
                    </span>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{provider.name}</p>
                    {provider.currencies.length > 0 && (
                      <p className="truncate text-[11px] text-muted-foreground">
                        {provider.currencies.join(" · ")}
                      </p>
                    )}
                  </div>
                  <Badge variant={provider.mode === "LIVE" ? "success" : "warning"}>
                    {provider.mode}
                  </Badge>
                  <Badge variant={provider.isReady ? "secondary" : "destructive"}>
                    {provider.isReady ? t("connect.ready") : t("connect.notReady")}
                  </Badge>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

export default function WalletConnectPage() {
  return (
    <Suspense
      fallback={
        <div className="flex justify-center py-20">
          <Spinner size="lg" />
        </div>
      }
    >
      <ConnectInner />
    </Suspense>
  );
}
