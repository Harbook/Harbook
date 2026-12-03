"use client";

import { useState, type KeyboardEvent } from "react";
import { useTranslations } from "next-intl";
import { Send } from "lucide-react";
import { Button, Textarea } from "@/components/ui";

export interface MessageComposerProps {
  onSend(body: string): Promise<void> | void;
  disabled?: boolean;
  sending?: boolean;
}

export function MessageComposer({
  onSend,
  disabled = false,
  sending = false,
}: MessageComposerProps) {
  const t = useTranslations("messages");
  const [body, setBody] = useState("");

  const submit = async () => {
    const trimmed = body.trim();
    if (!trimmed || sending || disabled) return;
    setBody("");
    try {
      await onSend(trimmed);
    } catch {
      // Restore the draft so nothing the user typed is lost.
      setBody(trimmed);
    }
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      void submit();
    }
  };

  return (
    <div className="border-t bg-background p-3">
      <div className="flex items-end gap-2">
        <Textarea
          value={body}
          onChange={(event) => setBody(event.target.value)}
          onKeyDown={onKeyDown}
          placeholder={t("typeMessage")}
          rows={2}
          maxLength={4000}
          disabled={disabled || sending}
          className="min-h-[52px] resize-none"
          aria-label={t("typeMessage")}
        />
        <Button
          onClick={() => void submit()}
          loading={sending}
          disabled={disabled || !body.trim()}
          aria-label={t("send")}
          className="h-[52px] px-4"
        >
          <Send className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
        </Button>
      </div>
      <p className="mt-1.5 text-[11px] text-muted-foreground">{t("enterToSend")}</p>
    </div>
  );
}
