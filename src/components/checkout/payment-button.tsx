"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { CreditCard, ExternalLink } from "lucide-react";
import { Button } from "@/components/ui";
import { api, ApiClientError } from "@/lib/api-client";
import { useToast } from "@/hooks/use-toast";

export interface PaymentButtonProps {
  /** Initiate a checkout for this content directly. */
  targetType: "ARTICLE" | "BOOK";
  targetId: string;
  locale?: string;
  onPaymentSuccess?(): void;
}

interface CheckoutSession {
  redirectUrl: string;
  orderId: string;
  orderNumber: string;
  gatewayKey: string;
}

/**
 * CHANGE (dynamic-gateways): the legacy `stripeCheckoutSessionId` and
 * `stripePaymentIntentId` props are gone. This button initiates a real
 * checkout through /payments/intent, which resolves whichever gateway the
 * admin set as default and returns that provider's redirect URL.
 *
 * No provider name, session id or SDK appears here.
 */
export function PaymentButton({
  targetType,
  targetId,
  locale,
  onPaymentSuccess,
}: PaymentButtonProps) {
  const t = useTranslations("checkout");
  const tMarket = useTranslations("marketplace");
  const tErrors = useTranslations("errors");
  const activeLocale = useLocale();
  const toast = useToast();
  const [loading, setLoading] = useState(false);

  const handlePayment = async () => {
    setLoading(true);
    try {
      const { session } = await api.post<{ session: CheckoutSession }>("/payments/intent", {
        targetType,
        targetId,
        locale: locale ?? activeLocale,
      });

      if (!session?.redirectUrl) {
        toast.error(tMarket("purchaseFailed"));
        return;
      }

      onPaymentSuccess?.();
      window.location.assign(session.redirectUrl);
    } catch (error) {
      toast.error(
        tMarket("purchaseFailed"),
        error instanceof ApiClientError ? error.message : tErrors("generic"),
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <Button
      size="lg"
      className="w-full gap-2"
      onClick={() => void handlePayment()}
      loading={loading}
      disabled={!targetType || !targetId}
    >
      <CreditCard className="h-5 w-5" aria-hidden="true" />
      {t("continueToPayment")}
      <ExternalLink className="h-3.5 w-3.5 rtl:-scale-x-100" aria-hidden="true" />
    </Button>
  );
}
