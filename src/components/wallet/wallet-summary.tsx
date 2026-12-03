"use client";

import { useLocale, useTranslations } from "next-intl";
import { Wallet, TrendingUp, Clock } from "lucide-react";
import { Card, CardContent } from "@/components/ui";
import { formatCurrency } from "@/lib/format";

export interface WalletData {
  walletId: string;
  currencyCode: string;
  availableCents: number;
  pendingCents: number;
  lifetimeEarnedCents: number;
}

export interface WalletSummaryProps {
  wallet: WalletData;
  onRequestPayout?: () => void;
  canRequestPayout?: boolean;
}

export function WalletSummary({
  wallet,
  onRequestPayout,
  canRequestPayout = true,
}: WalletSummaryProps) {
  const t = useTranslations("wallet");
  const locale = useLocale();

  return (
    <Card className="relative overflow-hidden">
      <div className="aurora absolute inset-0 opacity-40" aria-hidden="true" />
      <div className="relative p-6">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-[hsl(var(--teal)/0.15)]">
              <Wallet className="teal-text h-6 w-6" aria-hidden="true" />
            </span>
            <div>
              <p className="text-xs uppercase tracking-wider text-muted-foreground">
                {wallet.currencyCode}
              </p>
              <p className="text-3xl font-bold tabular-nums">
                {formatCurrency(wallet.availableCents, wallet.currencyCode, locale)}
              </p>
            </div>
          </div>
          {canRequestPayout && onRequestPayout && wallet.availableCents > 0 && (
            <button
              type="button"
              onClick={onRequestPayout}
              className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:opacity-90"
            >
              {t("requestPayout")}
            </button>
          )}
        </div>

        <div className="mt-6 grid grid-cols-2 gap-4 border-t pt-4">
          <div className="flex items-start gap-2">
            <Clock className="mt-0.5 h-4 w-4 text-muted-foreground" aria-hidden="true" />
            <div>
              <p className="text-xs text-muted-foreground">{t("pending")}</p>
              <p className="text-lg font-semibold tabular-nums">
                {formatCurrency(wallet.pendingCents, wallet.currencyCode, locale)}
              </p>
            </div>
          </div>
          <div className="flex items-start gap-2">
            <TrendingUp className="teal-text mt-0.5 h-4 w-4" aria-hidden="true" />
            <div>
              <p className="text-xs text-muted-foreground">{t("lifetime")}</p>
              <p className="text-lg font-semibold tabular-nums">
                {formatCurrency(wallet.lifetimeEarnedCents, wallet.currencyCode, locale)}
              </p>
            </div>
          </div>
        </div>
      </div>
    </Card>
  );
}
