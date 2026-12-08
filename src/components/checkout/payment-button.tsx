"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { CreditCard, ExternalLink } from "lucide-react";
import { Button } from "@/components/ui";
import { useToast } from "@/hooks/use-toast";

export interface PaymentButtonProps {
  stripeCheckoutSessionId: string | null;
  stripePaymentIntentId: string | null;
  onPaymentSuccess?(): void;
}

export function PaymentButton({
  stripeCheckoutSessionId,
  stripePaymentIntentId,
  onPaymentSuccess,
}: PaymentButtonProps) {
  const t = useTranslations("checkout");
  const tErrors = useTranslations("errors");
  const toast = useToast();
  const [loading, setLoading] = useState(false);

  const handlePayment = async () => {
    if (!stripeCheckoutSessionId && !stripePaymentIntentId) {
      toast.error(t("noPaymentMethod"));
      return;
    }

    setLoading(true);
    try {
      // Redirect to Stripe Checkout or Payment Intent confirmation
      if (stripeCheckoutSessionId) {
        // In a real app, this would redirect to Stripe Checkout URL
        // For now, we'll simulate success
        toast.success(t("paymentProcessing"));
        setTimeout(() => {
          onPaymentSuccess?.();
        }, 2000);
      } else {
        toast.error(tErrors("generic"));
      }
    } catch (error) {
      toast.error(tErrors("generic"), error instanceof Error ? error.message : undefined);
    } finally {
      setLoading(false);
    }
  };

  return (
    <Button
      size="lg"
      className="w-full gap-2"
      onClick={handlePayment}
      loading={loading}
      disabled={!stripeCheckoutSessionId && !stripePaymentIntentId}
    >
      <CreditCard className="h-5 w-5" aria-hidden="true" />
      {t("payNow")}
      <ExternalLink className="h-3.5 w-3.5 rtl:-scale-x-100" aria-hidden="true" />
    </Button>
  );
}
