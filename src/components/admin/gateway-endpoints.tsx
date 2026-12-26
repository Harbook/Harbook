"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Check, Copy, Webhook } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";

/**
 * CHANGE (dynamic-gateways): the provider-named event map is gone.
 *
 * Event suggestions now come from the adapter itself
 * (`capabilities.webhookEvents`, surfaced by listAdapters). This constant only
 * holds *strategy*-level defaults, and an adapter that declares nothing simply
 * has no suggestions — the admin types the events they need.
 */
export const ADAPTER_EVENTS: Record<string, string[]> = {
  "rest-api": [],
  "custom-webhook": [],
  manual: [],
};

export interface GatewayEndpointsProps {
  /** Gateway key entered by the admin; it becomes the webhook path segment. */
  gatewayKey: string;
  adapter: string;
  /** Persisted subscription list. Empty means "accept every event". */
  events?: string[];
  enabled?: boolean;
  /** Suggestions declared by the adapter, when available. */
  suggestedEvents?: string[];
}

export function GatewayEndpoints({
  gatewayKey,
  adapter,
  events,
  enabled = true,
  suggestedEvents,
}: GatewayEndpointsProps) {
  const t = useTranslations("gatewayConsole");
  const toast = useToast();
  const [origin, setOrigin] = useState("");
  const [copied, setCopied] = useState(false);

  // Read the origin after mount so server and client markup stay identical.
  useEffect(() => {
    setOrigin(window.location.origin);
  }, []);

  const url = origin && gatewayKey ? `${origin}/api/v1/webhooks/${gatewayKey}` : "";
  const subscribed =
    events && events.length > 0
      ? events
      : suggestedEvents && suggestedEvents.length > 0
        ? suggestedEvents
        : (ADAPTER_EVENTS[adapter] ?? []);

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

  return (
    <div className="space-y-3 rounded-lg border bg-muted/30 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Webhook className="ink-text h-4 w-4" aria-hidden="true" />
          <p className="text-sm font-semibold">{t("webhookUrl")}</p>
        </div>
        <Badge variant={enabled ? "success" : "secondary"}>
          {enabled ? t("webhookEnabled") : t("webhookDisabled")}
        </Badge>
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

      {subscribed.length > 0 && (
        <div className="space-y-1 border-t pt-3">
          <p className="text-xs font-semibold text-muted-foreground">{t("events")}</p>
          <ul className="flex flex-wrap gap-1">
            {subscribed.map((event) => (
              <li key={event} className="rounded bg-background px-2 py-0.5 font-mono text-[10px]">
                {event}
              </li>
            ))}
          </ul>
        </div>
      )}

      <p className="text-[11px] leading-5 text-muted-foreground">{t("webhookMappingHint")}</p>
    </div>
  );
}
