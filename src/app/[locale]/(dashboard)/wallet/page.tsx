"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { api } from "@/lib/api-client";
// import { Card, CardContent, Skeleton } from "@/components/ui";
import { PageHeader } from "@/components/shared/page-header";
import { ErrorState } from "@/components/shared/error-state";
import { WalletSummary, type WalletData } from "@/components/wallet/wallet-summary";
import { PayoutForm } from "@/components/wallet/payout-form";
import { LedgerTable } from "@/components/wallet/ledger-table";
import type { LedgerEntry } from "@/components/wallet/ledger-table";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

interface PlatformSettings {
  payoutMinimumCents: number;
}

export default function WalletPage() {
  const t = useTranslations("wallet");
  const locale = useLocale();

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

  const { data: settings } = useQuery({
    queryKey: ["platform", "settings"],
    queryFn: () =>
      api.get<{ settings: PlatformSettings }>("/admin/settings").then((d) => d.settings),
    retry: false,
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
            canRequestPayout={activeWallet.availableCents > 0}
          />

          <Card>
            <CardContent className="p-0">
              <div className="flex items-center justify-between border-b px-6 py-4">
                <h3 className="font-semibold">{t("ledger")}</h3>
                <Link
                  href="/wallet/ledger"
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
