"use client";

import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { Lock, ShoppingCart } from "lucide-react";
import { api, ApiClientError } from "@/lib/api-client";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useToast } from "@/hooks/use-toast";
import { formatCurrency } from "@/lib/format";

export interface CheckoutFormProps {
  productId: string;
  title: string;
  amountCents: number;
  currencyCode: string;
  onSuccess?(redirectUrl: string): void;
}

export function CheckoutForm({
  productId,
  title,
  amountCents,
  currencyCode,
  onSuccess,
}: CheckoutFormProps) {
  const t = useTranslations("payments");
  const tErrors = useTranslations("errors");
  const locale = useTranslations("common");
  const toast = useToast();
  const [agreed, setAgreed] = useState(false);

  const checkout = useMutation({
    mutationFn: () =>
      api.post<{ session: { redirectUrl: string; orderId: string } }>(
        "/marketplace/checkout",
        { productId },
      ),
    onSuccess: (result) => {
      if (onSuccess) {
        onSuccess(result.session.redirectUrl);
      } else {
        window.location.assign(result.session.redirectUrl);
      }
    },
    onError: (error) => {
      toast.error(
        t("checkoutFailed"),
        error instanceof ApiClientError ? error.message : undefined,
      );
    },
  });

  return (
    <Card className="ink-card grain">
      <CardContent className="space-y-5 p-6">
        {/* Product summary */}
        <div className="space-y-1">
          <p className="text-xs uppercase tracking-wider text-muted-foreground">
            {t("orderSummary")}
          </p>
          <p className="font-semibold">{title}</p>
        </div>

        {/* Price */}
        <div className="flex items-baseline justify-between border-y py-4">
          <span className="text-sm text-muted-foreground">{t("total")}</span>
          <span className="text-2xl font-bold tabular-nums teal-text">
            {formatCurrency(amountCents, currencyCode)}
          </span>
        </div>

        {/* Terms */}
        <label className="flex items-start gap-2 text-xs text-muted-foreground">
          <input
            type="checkbox"
            checked={agreed}
            onChange={(event) => setAgreed(event.target.checked)}
            className="mt-0.5 h-4 w-4"
          />
          <span>{t("agreeToTerms")}</span>
        </label>

        {/* Secure badge */}
        <div className="flex items-center gap-2 rounded-md bg-muted/40 p-2 text-xs text-muted-foreground">
          <Lock className="h-3.5 w-3.5 teal-text" aria-hidden="true" />
          <span>{t("secureCheckout")}</span>
        </div>

        {/* Submit */}
        <Button
          className="w-full"
          size="lg"
          onClick={() => checkout.mutate()}
          loading={checkout.isPending}
          disabled={!agreed}
        >
          <ShoppingCart className="me-2 h-4 w-4" aria-hidden="true" />
          {t("completePurchase")}
        </Button>

        {checkout.isError && (
          <p role="alert" className="text-center text-xs text-destructive">
            {checkout.error instanceof ApiClientError
              ? checkout.error.message
              : tErrors("generic")}
          </p>
        )}
      </CardContent>
    </Card>
  );
}