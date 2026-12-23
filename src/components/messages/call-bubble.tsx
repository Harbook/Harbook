"use client";

import { useLocale, useTranslations } from "next-intl";
import { Phone, PhoneCall, PhoneMissed, Video } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { CallSummary } from "@/server/calls/call.service";

/**
 * CHANGE (call-timeline): WhatsApp-style inline call entry. Missed calls now
 * live INSIDE the conversation (not only in notifications) with a one-tap
 * redial. Active calls (RINGING/ONGOING) are filtered out by the thread — the
 * overlay owns those.
 */
interface CallBubbleProps {
  call: CallSummary;
  viewerId: string;
  disabled?: boolean;
  onRedial(type: "VOICE" | "VIDEO"): void;
}

function formatDuration(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

export function CallBubble({ call, viewerId, disabled, onRedial }: CallBubbleProps) {
  const t = useTranslations("messages");
  const locale = useLocale();
  const outgoing = call.callerId === viewerId;
  const missed =
    !outgoing && (call.status === "MISSED" || call.status === "CANCELLED");
  const noAnswer =
    outgoing && (call.status === "MISSED" || call.status === "CANCELLED");
  const declined = call.status === "REJECTED";
  const failed = call.status === "FAILED";

  const label = missed
    ? t("missedCall", { defaultValue: "Missed call" })
    : noAnswer
      ? t("noAnswer", { defaultValue: "No answer" })
      : declined
        ? outgoing
          ? t("callDeclined", { defaultValue: "Call declined" })
          : t("youDeclined", { defaultValue: "You declined" })
        : failed
          ? t("callFailed", { defaultValue: "Call failed" })
          : outgoing
            ? t("outgoingCall", { defaultValue: "Outgoing call" })
            : t("incomingCallEntry", { defaultValue: "Incoming call" });

  const time = new Intl.DateTimeFormat(locale, {
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(call.endedAt ?? call.startedAt));

  const Icon = missed ? PhoneMissed : call.callType === "VIDEO" ? Video : Phone;

  return (
    <div className="my-2 flex justify-center">
      <div className="flex items-center gap-3 rounded-2xl border bg-card/90 px-4 py-2.5 shadow-sm backdrop-blur">
        <span
          className={cn(
            "flex h-9 w-9 shrink-0 items-center justify-center rounded-full",
            missed || failed
              ? "bg-red-500/10 text-red-500"
              : "bg-primary/10 text-primary",
          )}
        >
          <Icon className="h-4 w-4" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <p
            className={cn(
              "text-sm font-medium",
              (missed || failed) && "text-red-500",
            )}
          >
            {label}
          </p>
          <p className="text-[11px] text-muted-foreground">
            {time}
            {call.status === "ENDED" && call.durationSec > 0 && (
              <> · {formatDuration(call.durationSec)}</>
            )}
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          disabled={disabled}
          onClick={() => onRedial(call.callType)}
          className="ms-2 gap-1.5 rounded-full"
        >
          <PhoneCall className="h-3.5 w-3.5" aria-hidden="true" />
          {t("redial", { defaultValue: "Redial" })}
        </Button>
      </div>
    </div>
  );
}