"use client";

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { useTranslations } from "next-intl";
import { ImagePlus, Paperclip, Send, Smile, X } from "lucide-react";
import { api, ApiClientError } from "@/lib/api-client";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";

const QUICK_EMOJIS = ["😀", "😂", "❤️", "👍", "🔥", "🎉", "😍", "🙏"];

export interface PendingAttachment {
  url: string;
  mediaType: "IMAGE" | "VIDEO";
  name: string;
}

export interface MessageComposerProps {
  onSend(body: string, attachments?: PendingAttachment[]): Promise<void> | void;
  disabled?: boolean;
  sending?: boolean;
}

export function MessageComposer({
  onSend,
  disabled = false,
  sending = false,
}: MessageComposerProps) {
  const t = useTranslations("messages");
  const tRoot = useTranslations();
  const toast = useToast();

  const [body, setBody] = useState("");
  const [showEmoji, setShowEmoji] = useState(false);
  const [pendingAttachments, setPendingAttachments] = useState<PendingAttachment[]>([]);
  const [uploading, setUploading] = useState(false);

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = Math.min(el.scrollHeight, 120) + "px";
  }, [body]);

  const canSend =
    (body.trim().length > 0 || pendingAttachments.length > 0) && !sending && !uploading;

  const submit = async () => {
    if (!canSend) return;
    const trimmed = body.trim();
    const attachments = pendingAttachments;
    setBody("");
    setPendingAttachments([]);
    try {
      await onSend(trimmed, attachments.length > 0 ? attachments : undefined);
    } catch {
      setBody(trimmed);
      setPendingAttachments(attachments);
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

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    const isImage = file.type.startsWith("image/");
    const isVideo = file.type.startsWith("video/");
    if (!isImage && !isVideo) {
      toast.error(t("invalidFileType", { defaultValue: "Unsupported file type" }));
      return;
    }
    if (file.size > 20 * 1024 * 1024) {
      toast.error(t("fileTooLarge", { defaultValue: "File is larger than 20 MB" }));
      return;
    }

    setUploading(true);
    try {
      const form = new FormData();
      form.append("file", file);
      const result = await api.upload<{ url: string }>("/uploads", form);
      setPendingAttachments((prev) => [
        ...prev,
        {
          url: result.url,
          mediaType: isVideo ? "VIDEO" : "IMAGE",
          name: file.name,
        },
      ]);
    } catch (error) {
      toast.error(
        t("uploadFailed", { defaultValue: "Upload failed" }),
        error instanceof ApiClientError ? error.message : undefined,
      );
    } finally {
      setUploading(false);
      textareaRef.current?.focus();
    }
  };

  const removeAttachment = (index: number) => {
    setPendingAttachments((prev) => prev.filter((_, i) => i !== index));
  };

  return (
    <div className="relative shrink-0 border-t bg-card">
      {/* Attachment previews */}
      {pendingAttachments.length > 0 && (
        <div className="no-scrollbar flex gap-2 overflow-x-auto border-b p-2">
          {pendingAttachments.map((att, index) => (
            <div
              key={`${att.url}-${index}`}
              className="relative h-20 w-20 shrink-0 overflow-hidden rounded-lg border bg-black/5"
            >
              {att.mediaType === "VIDEO" ? (
                <video
                  src={att.url}
                  className="h-full w-full object-cover"
                  muted
                  preload="metadata"
                />
              ) : (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={att.url} alt={att.name} className="h-full w-full object-cover" />
              )}
              <button
                type="button"
                onClick={() => removeAttachment(index)}
                className="absolute end-1 top-1 flex h-5 w-5 items-center justify-center rounded-full bg-black/70 text-white transition-colors hover:bg-black"
                aria-label={tRoot("common.delete")}
              >
                <X className="h-3 w-3" aria-hidden="true" />
              </button>
              {att.mediaType === "VIDEO" && (
                <span className="absolute bottom-1 start-1 rounded bg-black/70 px-1 text-[9px] text-white">
                  ▶
                </span>
              )}
            </div>
          ))}
        </div>
      )}

      <div className="flex items-end gap-1.5 p-2 sm:gap-2 sm:p-3">
        {/* Attach button */}
        <Button
          type="button"
          variant="ghost"
          size="icon"
          onClick={() => fileInputRef.current?.click()}
          disabled={disabled || sending || uploading}
          aria-label={t("attach", { defaultValue: "Attach file" })}
          className="h-10 w-10 shrink-0 rounded-full"
        >
          {uploading ? (
            <ImagePlus className="h-5 w-5 animate-pulse" aria-hidden="true" />
          ) : (
            <Paperclip className="h-5 w-5" aria-hidden="true" />
          )}
        </Button>

        <input
          ref={fileInputRef}
          type="file"
          accept="image/*,video/*"
          className="hidden"
          onChange={handleFileSelect}
        />

        {/* Emoji button */}
        <Button
          type="button"
          variant="ghost"
          size="icon"
          onClick={() => setShowEmoji((v) => !v)}
          disabled={disabled || sending}
          aria-label={t("emoji", { defaultValue: "Emoji" })}
          className="hidden h-10 w-10 shrink-0 rounded-full sm:inline-flex"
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
          disabled={!canSend}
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
