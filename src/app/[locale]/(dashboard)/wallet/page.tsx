"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { api } from "@/lib/api-client";
import { PageHeader } from "@/components/shared/page-header";
import { ErrorState } from "@/components/shared/error-state";
import { WalletSummary, type WalletData } from "@/components/wallet/wallet-summary";
import { PayoutForm } from "@/components/wallet/payout-form";
import { LedgerTable } from "@/components/wallet/ledger-table";
import type { LedgerEntry } from "@/components/wallet/ledger-table";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

interface WalletSettings {
  payoutMinimumCents: number;
  payoutsEnabled: boolean;
  sellerOnboardingEnabled: boolean;
  refundWindowDays: number;
}

export default function WalletPage() {
  const t = useTranslations("wallet");

  const {
    data: walletsData,
    isLoading,
    isError,
    refetch,
  } = useQuery({
    queryKey: ["wallet", "list"],
    queryFn: () => api.get<{ wallets: WalletData[] }>("/wallet").then((d) => d.wallets),
  });

  const { data: ledgerData } = useQuery({
    queryKey: ["wallet", "ledger"],
    queryFn: () => api.getPage<LedgerEntry>("/wallet/ledger", { query: { page: 1, pageSize: 10 } }),
    enabled: (walletsData?.length ?? 0) > 0,
  });

  /**
   * CHANGE (wallet): read the seller-accessible route instead of
   * `/admin/settings`. Authors do not hold `admin:finance`, so the old call
   * returned 403 and the payout dialog never rendered.
   */
  const { data: settings } = useQuery({
    queryKey: ["wallet", "settings"],
    queryFn: () =>
      api.get<{ settings: WalletSettings }>("/wallet/settings").then((d) => d.settings),
    staleTime: 60_000,
  });

  const [payoutOpen, setPayoutOpen] = useState(false);
  const activeWallet = walletsData?.[0];

  return (
    <div className="space-y-6">
      <PageHeader
        title={t("wallet")}
        description={t("walletDesc")}
        actions={
          <Link
            href="/wallet/payouts"
            className="inline-flex h-10 items-center rounded-lg border px-4 text-sm font-semibold"
          >
            {t("viewPayouts")}
          </Link>
        }
      />

      {isError && <ErrorState onRetry={() => void refetch()} />}

      {isLoading ? (
        <Card>
          <CardContent className="p-6">
            <Skeleton className="h-32 w-full" />
          </CardContent>
        </Card>
      ) : !activeWallet ? (
        <Card>
          <CardContent className="p-8 text-center text-muted-foreground">
            {t("noWallets")}
          </CardContent>
        </Card>
      ) : (
        <>
          <WalletSummary
            wallet={activeWallet}
            onRequestPayout={() => setPayoutOpen(true)}
            canRequestPayout={activeWallet.availableCents > 0 && (settings?.payoutsEnabled ?? true)}
          />

          {/* CHANGE (wallet): explain a platform-wide payout freeze. */}
          {settings && !settings.payoutsEnabled && (
            <div className="rounded-lg border border-[hsl(var(--amber)/0.4)] bg-[hsl(var(--amber)/0.08)] p-4 text-sm">
              {t("connect.payoutsFrozen")}
            </div>
          )}

          <Card>
            <CardContent className="p-0">
              <div className="flex items-center justify-between border-b px-6 py-4">
                <h3 className="font-semibold">{t("ledger")}</h3>
                <Link
                  href={`/wallet/ledger?walletId=${activeWallet.walletId}`}
                  className="text-xs font-medium text-primary hover:underline"
                >
                  {t("viewLedger")} →
                </Link>
              </div>
              <div className="p-0">
                <LedgerTable
                  entries={ledgerData?.items ?? []}
                  currencyCode={activeWallet.currencyCode}
                />
              </div>
            </CardContent>
          </Card>

          {settings && (
            <PayoutForm
              open={payoutOpen}
              onOpenChange={setPayoutOpen}
              walletId={activeWallet.walletId}
              availableCents={activeWallet.availableCents}
              currencyCode={activeWallet.currencyCode}
              minimumCents={settings.payoutMinimumCents}
            />
          )}
        </>
      )}
    </div>
  );
}
