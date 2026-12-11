"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Check, Copy, Webhook } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";

export interface GatewayEndpointsProps {
  /** Gateway key entered by the admin; it becomes the webhook path segment. */
  gatewayKey: string;
  adapter: string;
}

/**
 * Shows the platform-generated webhook URL for a gateway so the admin can paste
 * it into the provider dashboard, plus the events the adapter listens for.
 * The URL is derived from the gateway key, so every provider gets its own route.
 */
export function GatewayEndpoints({ gatewayKey, adapter }: GatewayEndpointsProps) {
  const t = useTranslations("admin");
  const toast = useToast();
  const [origin, setOrigin] = useState("");
  const [copied, setCopied] = useState(false);

  // Read the origin after mount so server and client markup stay identical.
  useEffect(() => {
    setOrigin(window.location.origin);
  }, []);

  const url = origin ? `${origin}/api/v1/webhooks/${gatewayKey}` : "";

  const events: Record<string, string[]> = {
    stripe: [
      "checkout.session.completed",
      "invoice.payment_succeeded",
      "customer.subscription.updated",
      "customer.subscription.deleted",
      "payment_intent.succeeded",
      "payment_intent.payment_failed",
      "charge.refunded",
    ],
    "rest-api": [],
    "custom-webhook": [],
    manual: [],
  };

  const copy = async () => {
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error(t("copyFailed"));
    }
  };

  const listed = events[adapter] ?? [];

  return (
    <div className="space-y-3 rounded-lg border bg-muted/30 p-4">
      <div className="flex items-center gap-2">
        <Webhook className="ink-text h-4 w-4" aria-hidden="true" />
        <p className="text-sm font-semibold">{t("webhookUrl")}</p>
      </div>

      <p className="text-xs text-muted-foreground">{t("webhookUrlHint")}</p>

      <div className="flex flex-wrap items-center gap-2">
        <code className="min-w-0 flex-1 break-all rounded-md border bg-background px-3 py-2 font-mono text-xs">
          {url || "…"}
        </code>
        <Button size="sm" variant="outline" onClick={() => void copy()} disabled={!url}>
          {copied ? (
            <Check className="me-1.5 h-3.5 w-3.5" aria-hidden="true" />
          ) : (
            <Copy className="me-1.5 h-3.5 w-3.5" aria-hidden="true" />
          )}
          {copied ? t("copied") : t("copy")}
        </Button>
      </div>

      {listed.length > 0 && (
        <div className="space-y-1 border-t pt-3">
          <p className="text-xs font-semibold text-muted-foreground">{t("subscribeToEvents")}</p>
          <ul className="flex flex-wrap gap-1">
            {listed.map((event) => (
              <li key={event} className="rounded bg-background px-2 py-0.5 font-mono text-[10px]">
                {event}
              </li>
            ))}
          </ul>
        </div>
      )}

      {adapter === "rest-api" || adapter === "custom-webhook" ? (
        <p className="text-[11px] leading-5 text-muted-foreground">{t("webhookMappingHint")}</p>
      ) : null}
    </div>
  );
}
