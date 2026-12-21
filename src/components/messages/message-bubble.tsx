"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { CornerUpLeft, Pencil, Trash2 } from "lucide-react";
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
  onReply(): void;
  onEdit(newBody: string): void;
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
  return new Intl.DateTimeFormat(locale, { hour: "2-digit", minute: "2-digit" }).format(
    new Date(iso),
  );
}

export function MessageBubble({
  message,
  viewerId,
  isLastInGroup,
  onDelete,
  onReply,
  onEdit,
}: MessageBubbleProps) {
  const t = useTranslations("messages");
  const tCommon = useTranslations("common");
  const locale = useLocale();
  const mine = message.sender.id === viewerId;
  const storyReply = findStoryReply(message.attachments);

  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(message.body);

  const startEdit = () => {
    setDraft(message.body);
    setEditing(true);
  };

  const cancelEdit = () => {
    setEditing(false);
    setDraft(message.body);
  };

  const saveEdit = () => {
    const trimmed = draft.trim();
    if (!trimmed || trimmed === message.body) {
      cancelEdit();
      return;
    }
    onEdit(trimmed);
    setEditing(false);
  };

  return (
    <div
      id={`msg-${message.id}`}
      className={cn(
        "group flex items-end gap-1.5",
        mine ? "flex-row-reverse" : "flex-row",
        isLastInGroup ? "mb-2" : "mb-0.5",
      )}
    >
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

      <div
        className={cn(
          "relative max-w-[75%] rounded-2xl px-3.5 py-2 text-sm leading-relaxed shadow-sm",
          mine
            ? "rounded-br-md bg-primary text-primary-foreground"
            : "rounded-bl-md bg-secondary text-secondary-foreground",
        )}
      >
        {/* Story reply preview */}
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

        {/* Reply-to preview */}
        {message.replyTo && (
          <button
            type="button"
            onClick={() => {
              document
                .getElementById(`msg-${message.replyTo!.id}`)
                ?.scrollIntoView({ behavior: "smooth", block: "center" });
            }}
            className={cn(
              "mb-2 flex w-full flex-col gap-0.5 rounded-lg border-s-2 p-2 text-start text-xs transition-colors",
              mine
                ? "border-primary-foreground/40 bg-primary-foreground/10 hover:bg-primary-foreground/15"
                : "border-primary/60 bg-primary/5 hover:bg-primary/10",
            )}
          >
            <span className="font-semibold opacity-80">
              {message.replyTo.senderName ?? message.replyTo.senderUsername}
            </span>
            <span className="line-clamp-2 opacity-70">{message.replyTo.body}</span>
          </button>
        )}

        {/* Body — editing or static */}
        {editing ? (
          <div className="space-y-1.5">
            <textarea
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  saveEdit();
                }
                if (e.key === "Escape") cancelEdit();
              }}
              className={cn(
                "w-full rounded-lg border p-2 text-sm",
                mine
                  ? "border-primary-foreground/30 bg-primary-foreground/10 text-primary-foreground"
                  : "border-border bg-background text-foreground",
              )}
              rows={2}
              autoFocus
            />
            <div className="flex justify-end gap-1">
              <button
                type="button"
                onClick={cancelEdit}
                className="rounded px-2 py-1 text-[11px] opacity-80 hover:opacity-100"
              >
                {tCommon("cancel")}
              </button>
              <button
                type="button"
                onClick={saveEdit}
                className="rounded bg-primary-foreground/20 px-2 py-1 text-[11px] font-semibold hover:bg-primary-foreground/30"
              >
                {tCommon("save")}
              </button>
            </div>
          </div>
        ) : (
          <p className="whitespace-pre-wrap break-words">{message.body}</p>
        )}

        {/* Meta */}
        <div className="mt-1 flex items-center gap-1.5">
          <p
            className={cn(
              "text-[10px]",
              mine ? "text-primary-foreground/70" : "text-muted-foreground",
            )}
          >
            {formatTime(message.createdAt, locale)}
          </p>
          {message.editedAt && (
            <span
              className={cn(
                "text-[10px]",
                mine ? "text-primary-foreground/60" : "text-muted-foreground",
              )}
            >
              · {t("edited", { defaultValue: "edited" })}
            </span>
          )}
        </div>
      </div>

      {/* Hover actions */}
      {!editing && (
        <div className="flex flex-col gap-0.5 self-end opacity-0 transition-opacity group-hover:opacity-100">
          <button
            type="button"
            onClick={onReply}
            className="rounded p-1 text-muted-foreground hover:text-primary"
            aria-label={t("reply", { defaultValue: "Reply" })}
          >
            <CornerUpLeft className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          {mine && (
            <>
              <button
                type="button"
                onClick={startEdit}
                className="rounded p-1 text-muted-foreground hover:text-primary"
                aria-label={tCommon("edit")}
              >
                <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={onDelete}
                className="rounded p-1 text-muted-foreground hover:text-destructive"
                aria-label={t("deleteMessage", { defaultValue: "Delete message" })}
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}