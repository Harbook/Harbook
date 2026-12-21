"use client";

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { useTranslations } from "next-intl";
import { Send, Smile } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const QUICK_EMOJIS = ["😀", "😂", "❤️", "👍", "🔥", "🎉", "😍", "🙏"];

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
  const [showEmoji, setShowEmoji] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // Auto-resize textarea
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = Math.min(el.scrollHeight, 120) + "px";
  }, [body]);

  const submit = async () => {
    const trimmed = body.trim();
    if (!trimmed || sending || disabled) return;
    setBody("");
    try {
      await onSend(trimmed);
    } catch {
      setBody(trimmed);
    }
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      void submit();
    }
  };

  const insertEmoji = (emoji: string) => {
    setBody((prev) => prev + emoji);
    setShowEmoji(false);
    textareaRef.current?.focus();
  };

  return (
    <div className="relative shrink-0 border-t bg-card p-2 sm:p-3">
      <div className="flex items-end gap-1.5 sm:gap-2">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          onClick={() => setShowEmoji((v) => !v)}
          disabled={disabled || sending}
          aria-label={t("emoji", { defaultValue: "Emoji" })}
          className="h-10 w-10 shrink-0 rounded-full"
        >
          <Smile className="h-5 w-5" aria-hidden="true" />
        </Button>

        <textarea
          ref={textareaRef}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          onKeyDown={onKeyDown}
          placeholder={t("typeMessage")}
          rows={1}
          maxLength={4000}
          disabled={disabled || sending}
          className={cn(
            "max-h-[120px] min-h-[40px] flex-1 resize-none rounded-2xl border-0 bg-muted/60 px-4 py-2.5 text-sm",
            "focus:outline-none focus:ring-2 focus:ring-primary/50",
            "placeholder:text-muted-foreground disabled:opacity-50",
          )}
          aria-label={t("typeMessage")}
        />

        <Button
          onClick={() => void submit()}
          disabled={disabled || sending || !body.trim()}
          size="icon"
          className="h-10 w-10 shrink-0 rounded-full"
          aria-label={t("send")}
        >
          <Send className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
        </Button>
      </div>

      {showEmoji && (
        <div className="absolute bottom-full start-2 mb-2 rounded-xl border bg-card p-2 shadow-lg">
          <div className="flex flex-wrap gap-1">
            {QUICK_EMOJIS.map((emoji) => (
              <button
                key={emoji}
                type="button"
                onClick={() => insertEmoji(emoji)}
                className="flex h-10 w-10 items-center justify-center rounded-lg text-xl transition-transform hover:scale-110 active:scale-95"
              >
                {emoji}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
