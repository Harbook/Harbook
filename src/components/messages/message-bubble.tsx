"use client";

import { useLocale, useTranslations } from "next-intl";
import { Trash2 } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { Avatar } from "@/components/ui";
import { cn } from "@/lib/utils";
import type { MessageView, StoryReplyAttachment } from "@/types/messaging.types";

interface MessageBubbleProps {
  message: MessageView;
  viewerId: string;
  isFirstInGroup: boolean;
  isLastInGroup: boolean;
  onDelete(): void;
}

function findStoryReply(attachments: unknown): StoryReplyAttachment | null {
  if (!Array.isArray(attachments)) return null;
  for (const item of attachments) {
    if (
      item &&
      typeof item === "object" &&
      "type" in item &&
      (item as { type?: unknown }).type === "story_reply"
    ) {
      return item as StoryReplyAttachment;
    }
  }
  return null;
}

function formatTime(iso: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, {
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(iso));
}

export function MessageBubble({
  message,
  viewerId,
  isLastInGroup,
  onDelete,
}: MessageBubbleProps) {
  const t = useTranslations("messages");
  const locale = useLocale();
  const mine = message.sender.id === viewerId;
  const storyReply = findStoryReply(message.attachments);

  return (
    <div
      className={cn(
        "group flex items-end gap-1.5",
        mine ? "flex-row-reverse" : "flex-row",
        isLastInGroup ? "mb-2" : "mb-0.5",
      )}
    >
      {/* Avatar (others, last in group only — WhatsApp style) */}
      {!mine && (
        <div className="w-8 shrink-0">
          {isLastInGroup && (
            <Link href={`/authors/${message.sender.username}`}>
              <Avatar
                src={message.sender.avatarUrl}
                name={message.sender.name ?? message.sender.username}
                size="sm"
                className="h-8 w-8"
              />
            </Link>
          )}
        </div>
      )}

      {/* Bubble */}
      <div
        className={cn(
          "max-w-[75%] rounded-2xl px-3.5 py-2 text-sm leading-relaxed shadow-sm",
          mine
            ? "rounded-br-md bg-primary text-primary-foreground"
            : "rounded-bl-md bg-secondary text-secondary-foreground",
        )}
      >
        {storyReply && (
          <div
            className={cn(
              "mb-2 flex items-center gap-2 rounded-lg border p-1.5",
              mine ? "border-primary-foreground/20" : "border-border",
            )}
          >
            <div className="h-14 w-10 shrink-0 overflow-hidden rounded bg-black/10">
              {storyReply.storyMediaType === "VIDEO" ? (
                <video
                  src={storyReply.storyMediaUrl}
                  className="h-full w-full object-cover"
                  muted
                  preload="metadata"
                />
              ) : (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={storyReply.storyMediaUrl}
                  alt=""
                  className="h-full w-full object-cover"
                />
              )}
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-[10px] font-medium opacity-80">
                {t("repliedToStory", { defaultValue: "Replied to story" })}
              </p>
              {storyReply.storyTextOverlay && (
                <p className="line-clamp-2 text-[10px] opacity-60">
                  {storyReply.storyTextOverlay}
                </p>
              )}
            </div>
          </div>
        )}

        <p className="whitespace-pre-wrap break-words">{message.body}</p>

        <p
          className={cn(
            "mt-1 text-[10px]",
            mine ? "text-primary-foreground/70" : "text-muted-foreground",
          )}
        >
          {formatTime(message.createdAt, locale)}
        </p>
      </div>

      {/* Delete button on hover (own messages only) */}
      {mine && (
        <button
          type="button"
          onClick={onDelete}
          className="self-end rounded p-1 text-muted-foreground opacity-0 transition-opacity hover:text-destructive group-hover:opacity-100"
          aria-label={t("deleteMessage", { defaultValue: "Delete message" })}
        >
          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      )}
    </div>
  );
}