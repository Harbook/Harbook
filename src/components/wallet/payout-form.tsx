"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useLocale, useTranslations } from "next-intl";
import {
  Button,
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
} from "@/components/ui";
import { api, ApiClientError } from "@/lib/api-client";
import { useToast } from "@/hooks/use-toast";
import { formatCurrency } from "@/lib/format";

export interface PayoutFormProps {
  open: boolean;
  onOpenChange(open: boolean): void;
  walletId: string;
  availableCents: number;
  currencyCode: string;
  minimumCents: number;
}

export function PayoutForm({
  open,
  onOpenChange,
  walletId,
  availableCents,
  currencyCode,
  minimumCents,
}: PayoutFormProps) {
  const t = useTranslations("wallet");
  const tCommon = useTranslations("common");
  const tRoot = useTranslations();
  const locale = useLocale();
  const toast = useToast();
  const queryClient = useQueryClient();

  const [amountInput, setAmountInput] = useState("");
  const amountCents = Math.round(Number(amountInput) * 100);

  const mutation = useMutation({
    mutationFn: () => api.post("/wallet/payouts/request", { walletId, amountCents }),
    onSuccess: () => {
      toast.success(t("payoutRequested") ?? "Payout requested");
      onOpenChange(false);
      setAmountInput("");
      void queryClient.invalidateQueries({ queryKey: ["wallet"] });
    },
    onError: (error) => {
      toast.error(
        tRoot("errors.generic"),
        error instanceof ApiClientError ? error.message : undefined,
      );
    },
  });

  const isValid = amountCents >= minimumCents && amountCents <= availableCents;
  const hint =
    amountCents > availableCents
      ? `Cannot exceed ${formatCurrency(availableCents, currencyCode, locale)}`
      : amountCents < minimumCents
        ? `Minimum: ${formatCurrency(minimumCents, currencyCode, locale)}`
        : undefined;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{t("requestPayout")}</DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          <div className="rounded-lg border bg-muted/40 p-4">
            <p className="text-xs text-muted-foreground">{t("available")}</p>
            <p className="text-2xl font-bold tabular-nums">
              {formatCurrency(availableCents, currencyCode, locale)}
            </p>
          </div>

          <Input
            label={t("amount")}
            type="number"
            min="0"
            step="0.01"
            value={amountInput}
            onChange={(e) => setAmountInput(e.target.value)}
            error={hint}
            hint={hint ? undefined : `${currencyCode}`}
          />

          <div className="flex gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setAmountInput((availableCents / 100).toFixed(2))}
            >
              Max
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setAmountInput((Math.min(availableCents, 10000) / 100).toFixed(2))}
            >
              {formatCurrency(10000, currencyCode, locale)}
            </Button>
          </div>
        </div>

        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={mutation.isPending}
          >
            {tCommon("cancel")}
          </Button>
          <Button
            onClick={() => mutation.mutate()}
            loading={mutation.isPending}
            disabled={!isValid}
          >
            {tCommon("confirm")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
