"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Check, CheckCheck, CornerUpLeft, Pencil, SmilePlus, Trash2 } from "lucide-react";
import { motion, useMotionValue, useTransform } from "framer-motion";
import { Link } from "@/i18n/navigation";
import { Avatar } from "@/components/ui";
import { MediaViewer } from "@/components/shared/media-viewer";
import { cn } from "@/lib/utils";
import type {
  MessageView,
  StoryReplyAttachment,
  MediaAttachment,
} from "@/types/messaging.types";

const REACTIONS = ["❤️", "😂", "👍", "🔥", "😮", "😢", "🎉"];

// CHANGE (long-messages): bodies beyond these limits clamp to 12 lines with
// a Read more / Show less toggle — neither party scrolls a kilometer-tall bubble.
const LONG_CHARS = 700;
const LONG_LINES = 14;

interface MessageBubbleProps {
  message: MessageView;
  viewerId: string;
  isFirstInGroup: boolean;
  isLastInGroup: boolean;
  seen?: boolean;
  onDelete(): void;
  onReply(): void;
  onEdit(newBody: string): void;
  onReact(emoji: string): void;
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

function findMediaAttachments(attachments: unknown): MediaAttachment[] {
  if (!Array.isArray(attachments)) return [];
  const result: MediaAttachment[] = [];
  for (const item of attachments) {
    if (
      item &&
      typeof item === "object" &&
      "type" in item &&
      (item as { type?: unknown }).type === "media" &&
      "url" in item &&
      typeof (item as { url?: unknown }).url === "string"
    ) {
      const obj = item as { url: string; mediaType?: string };
      result.push({
        type: "media",
        url: obj.url,
        mediaType: obj.mediaType === "VIDEO" ? "VIDEO" : "IMAGE",
      });
    }
  }
  return result;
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
  // CHANGE (read-receipts): defaults to false so any caller that doesn't
  // pass `seen` keeps rendering the single ✓ (sent) state.
  seen = false,
  onDelete,
  onReply,
  onEdit,
  onReact,
}: MessageBubbleProps) {
  const t = useTranslations("messages");
  const tCommon = useTranslations("common");
  const locale = useLocale();
  const mine = message.sender.id === viewerId;
  const storyReply = findStoryReply(message.attachments);
  const mediaAttachments = findMediaAttachments(message.attachments);
  const imageAttachments = mediaAttachments.filter((a) => a.mediaType === "IMAGE");
  const videoAttachments = mediaAttachments.filter((a) => a.mediaType === "VIDEO");

  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(message.body);
  const [viewerOpen, setViewerOpen] = useState(false);
  const [viewerIndex, setViewerIndex] = useState(0);
  const [showPicker, setShowPicker] = useState(false);
  const [pickerPos, setPickerPos] = useState({ x: 0, y: 0 });
  // CHANGE (long-messages): per-bubble expand toggle for clamped bodies.
  const [expanded, setExpanded] = useState(false);

  const isLong =
    message.body.length > LONG_CHARS ||
    (message.body.match(/\n/g)?.length ?? 0) > LONG_LINES;

  // Swipe-to-reply
  const x = useMotionValue(0);
  const replyIndicatorOpacity = useTransform(x, [0, 40, 80], [0, 0.5, 1]);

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

  const openReactionPicker = (e: React.MouseEvent<HTMLButtonElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    setPickerPos({
      x: rect.left + rect.width / 2,
      y: rect.top,
    });
    setShowPicker(true);
  };

  const pickReaction = (emoji: string) => {
    onReact(emoji);
    setShowPicker(false);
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

      {/* CHANGE (long-messages): min-w-0 lets the flex child actually shrink;
          the rem cap keeps bubbles readable on ultra-wide threads instead of
          stretching to 75% of a 1400px container. */}
      <div
        className={cn(
          "flex min-w-0 max-w-[85%] flex-col sm:max-w-[75%] xl:max-w-[44rem]",
          mine ? "items-end" : "items-start",
        )}
      >
        {/* Swipe indicator */}
        <motion.div
          style={{ opacity: replyIndicatorOpacity }}
          className={cn(
            "pointer-events-none absolute top-1/2 -translate-y-1/2",
            mine ? "-start-8" : "-end-8",
          )}
        >
          <CornerUpLeft
            className={cn(
              "h-5 w-5 text-primary",
              mine ? "" : "rtl:rotate-180",
            )}
            aria-hidden="true"
          />
        </motion.div>

        <motion.div
          style={{ x }}
          drag="x"
          dragConstraints={{ left: 0, right: 90 }}
          dragElastic={0.15}
          dragMomentum={false}
          onDragEnd={(_, info) => {
            if (info.offset.x > 55) {
              onReply();
            }
          }}
          className={cn(
            // CHANGE (long-messages): w-fit + max-w-full keep the bubble
            // hugging its content while never overflowing the capped column.
            "relative w-fit max-w-full rounded-2xl px-3.5 py-2 text-sm leading-relaxed shadow-sm",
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

          {/* Media attachments */}
          {mediaAttachments.length > 0 && (
            <div className="mb-2 space-y-1.5">
              {videoAttachments.map((att, i) => (
                <video
                  key={`v-${i}`}
                  src={att.url}
                  controls
                  preload="metadata"
                  className="max-h-64 w-full rounded-lg bg-black"
                >
                  <track kind="captions" />
                </video>
              ))}
              {imageAttachments.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setViewerIndex(0);
                    setViewerOpen(true);
                  }}
                  className="block overflow-hidden rounded-lg"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={imageAttachments[0]!.url}
                    alt=""
                    className="max-h-64 cursor-zoom-in object-cover transition-opacity hover:opacity-90"
                  />
                  {imageAttachments.length > 1 && (
                    <span className="pointer-events-none absolute inset-0 flex items-center justify-center">
                      <span className="rounded-full bg-black/60 px-2 py-0.5 text-xs font-semibold text-white">
                        +{imageAttachments.length - 1}
                      </span>
                    </span>
                  )}
                </button>
              )}
            </div>
          )}

          {/* Body — CHANGE (long-messages): anywhere-wrapping kills the narrow
              vertical column for unbroken strings; long bodies clamp to 12
              lines with a Read more / Show less toggle. */}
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
            message.body && (
              <>
                <p
                  className={cn(
                    "whitespace-pre-wrap break-words [overflow-wrap:anywhere]",
                    isLong && !expanded && "line-clamp-[12]",
                  )}
                >
                  {message.body}
                </p>
                {isLong && (
                  <button
                    type="button"
                    onClick={() => setExpanded((v) => !v)}
                    className="mt-1 text-[11px] font-semibold underline-offset-2 opacity-80 hover:underline hover:opacity-100"
                  >
                    {expanded
                      ? t("showLess", { defaultValue: "Show less" })
                      : t("readMore", { defaultValue: "Read more" })}
                  </button>
                )}
              </>
            )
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
            {/* CHANGE (read-receipts): WhatsApp-style ticks on own messages.
                ✓  = sent (persisted server-side — every rendered message is).
                ✓✓ = seen (the other participant's lastReadAt cursor passed
                this message's createdAt). A separate "delivered" state would
                require per-device delivery acks and is intentionally omitted. */}
            {mine && (
              <span
                className={cn(
                  "inline-flex items-center",
                  seen ? "text-sky-300" : "text-primary-foreground/70",
                )}
                aria-label={
                  seen
                    ? t("seen", { defaultValue: "Seen" })
                    : t("sent", { defaultValue: "Sent" })
                }
              >
                {seen ? (
                  <CheckCheck className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                )}
              </span>
            )}
          </div>
        </motion.div>

        {/* Reactions strip */}
        {message.reactions.length > 0 && (
          <div
            className={cn(
              "mt-1 flex flex-wrap gap-1",
              mine ? "justify-end" : "justify-start",
            )}
          >
            {message.reactions.map((r) => (
              <button
                key={r.emoji}
                type="button"
                onClick={() => onReact(r.emoji)}
                className={cn(
                  "inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-xs transition-colors",
                  r.mine
                    ? "bg-primary/20 text-primary ring-1 ring-primary/40"
                    : "bg-muted hover:bg-muted/80",
                )}
              >
                <span className="leading-none">{r.emoji}</span>
                {r.count > 1 && (
                  <span className="tabular-nums text-[10px] font-medium">{r.count}</span>
                )}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Actions (hover on desktop; always visible on mobile) */}
      {!editing && (
        <div className="flex flex-col gap-0.5 self-end opacity-100 transition-opacity md:opacity-0 md:group-hover:opacity-100">
          <button
            type="button"
            onClick={onReply}
            className="rounded p-1 text-muted-foreground hover:text-primary"
            aria-label={t("reply", { defaultValue: "Reply" })}
          >
            <CornerUpLeft className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={openReactionPicker}
            className="rounded p-1 text-muted-foreground hover:text-primary"
            aria-label={t("react", { defaultValue: "React" })}
          >
            <SmilePlus className="h-3.5 w-3.5" aria-hidden="true" />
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

      {/* Reaction picker (fixed positioning) */}
      {showPicker && (
        <>
          <div
            className="fixed inset-0 z-40"
            onClick={() => setShowPicker(false)}
            aria-hidden="true"
          />
          <div
            className="fixed z-50 flex gap-0.5 rounded-full bg-card p-1 shadow-xl ring-1 ring-border"
            style={{
              left: pickerPos.x,
              top: pickerPos.y - 52,
              transform: "translateX(-50%)",
            }}
          >
            {REACTIONS.map((emoji) => (
              <button
                key={emoji}
                type="button"
                onClick={() => pickReaction(emoji)}
                className="rounded-full p-1.5 text-xl transition-transform hover:scale-125 active:scale-95"
              >
                {emoji}
              </button>
            ))}
          </div>
        </>
      )}

      {/* Image viewer */}
      <MediaViewer
        images={imageAttachments.map((a) => a.url)}
        initialIndex={viewerIndex}
        open={viewerOpen}
        onClose={() => setViewerOpen(false)}
      />
    </div>
  );
}