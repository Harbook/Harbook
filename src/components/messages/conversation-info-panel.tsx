"use client";

import { useEffect, useMemo, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Check, ExternalLink, FileText, Globe, Phone, Play, User, Video, X } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { MediaViewer } from "@/components/shared/media-viewer";
import { formatRelativeTime } from "@/lib/format";
import { useConversationSettings, WALLPAPERS } from "@/hooks/use-conversation-settings";
import { cn } from "@/lib/utils";
import type { MessageView, MediaAttachment } from "@/types/messaging.types";

/**
 * CHANGE (conversation-info): clicking the header avatar/name opens THIS
 * panel instead of navigating away. Profile navigation is preserved inside
 * ("View profile"). Houses: user card, shared media / links / files, and
 * per-conversation settings (wallpaper, sounds, notification mute).
 */

interface OtherUser {
  id: string;
  username: string;
  name: string | null;
  avatarUrl: string | null;
}

interface ConversationInfoPanelProps {
  open: boolean;
  onClose(): void;
  conversationId: string;
  other: OtherUser;
  messages: MessageView[];
  online: boolean;
  lastSeenAt: string | null;
  muted: boolean;
  onToggleMute(muted: boolean): void;
  onVoiceCall(): void;
  onVideoCall(): void;
  callDisabled?: boolean;
}

type Tab = "media" | "links" | "files";

const URL_RE = /(https?:\/\/[^\s<>"']+)/g;

function collectMedia(messages: MessageView[]): MediaAttachment[] {
  const out: MediaAttachment[] = [];
  for (const m of messages) {
    if (!Array.isArray(m.attachments)) continue;
    for (const a of m.attachments) {
      if (!a || typeof a !== "object") continue;
      const obj = a as { type?: unknown; url?: unknown; mediaType?: unknown };
      if (obj.type === "media" && typeof obj.url === "string") {
        out.push({
          type: "media",
          url: obj.url,
          mediaType: obj.mediaType === "VIDEO" ? "VIDEO" : "IMAGE",
        });
      }
      const story = a as {
        type?: unknown;
        storyMediaUrl?: unknown;
        storyMediaType?: unknown;
      };
      if (story.type === "story_reply" && typeof story.storyMediaUrl === "string") {
        out.push({
          type: "media",
          url: story.storyMediaUrl,
          mediaType: story.storyMediaType === "VIDEO" ? "VIDEO" : "IMAGE",
        });
      }
    }
  }
  return out.reverse();
}

function collectLinks(messages: MessageView[]): string[] {
  const set = new Set<string>();
  for (const m of messages) {
    for (const match of m.body.match(URL_RE) ?? []) set.add(match);
  }
  return Array.from(set).reverse();
}

export function ConversationInfoPanel({
  open,
  onClose,
  conversationId,
  other,
  messages,
  online,
  lastSeenAt,
  muted,
  onToggleMute,
  onVoiceCall,
  onVideoCall,
  callDisabled,
}: ConversationInfoPanelProps) {
  const t = useTranslations("messages");
  const locale = useLocale();
  const settings = useConversationSettings(conversationId);
  const [tab, setTab] = useState<Tab>("media");
  const [viewerOpen, setViewerOpen] = useState(false);
  const [viewerIndex, setViewerIndex] = useState(0);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  const media = useMemo(() => collectMedia(messages), [messages]);
  const links = useMemo(() => collectLinks(messages), [messages]);
  const images = useMemo(
    () => media.filter((m) => m.mediaType === "IMAGE").map((m) => m.url),
    [media],
  );

  if (!open) return null;

  const tabs: Array<{ id: Tab; label: string; count: number }> = [
    { id: "media", label: t("tabMedia", { defaultValue: "Media" }), count: media.length },
    { id: "links", label: t("tabLinks", { defaultValue: "Links" }), count: links.length },
    { id: "files", label: t("tabFiles", { defaultValue: "Files" }), count: 0 },
  ];

  return (
    <div className="fixed inset-0 z-[300]">
      <button
        type="button"
        aria-label={t("closeInfo", { defaultValue: "Close" })}
        onClick={onClose}
        className="absolute inset-0 bg-black/50 backdrop-blur-sm duration-200 animate-in fade-in"
      />
      <aside
        className="absolute end-0 top-0 flex h-full w-full max-w-md flex-col border-s bg-card shadow-2xl duration-300 animate-in slide-in-from-right rtl:slide-in-from-left"
        role="dialog"
        aria-modal="true"
        aria-label={t("conversationInfo", { defaultValue: "Conversation info" })}
      >
        <div className="flex shrink-0 items-center justify-between border-b px-4 py-3">
          <h2 className="text-sm font-semibold">
            {t("conversationInfo", { defaultValue: "Conversation info" })}
          </h2>
          <Button
            variant="ghost"
            size="icon"
            className="h-8 w-8"
            onClick={onClose}
            aria-label={t("closeInfo", { defaultValue: "Close" })}
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </Button>
        </div>

        <div className="hb-scroll min-h-0 flex-1 overflow-y-auto">
          {/* User card */}
          <div className="flex flex-col items-center gap-2 border-b px-6 py-6 text-center">
            <div className="relative">
              <Avatar
                src={other.avatarUrl}
                name={other.name ?? other.username}
                size="xl"
                className="h-24 w-24"
              />
              {online && (
                <span className="absolute bottom-1 end-1 h-4 w-4 rounded-full bg-emerald-500 ring-2 ring-card" />
              )}
            </div>
            <p className="text-lg font-semibold">{other.name ?? other.username}</p>
            <p className="text-xs text-muted-foreground">
              {online
                ? t("activeNow", { defaultValue: "Active now" })
                : lastSeenAt
                  ? t("lastSeen", {
                      defaultValue: "Last seen {time}",
                      time: formatRelativeTime(lastSeenAt, locale),
                    })
                  : `@${other.username}`}
            </p>
            <div className="mt-2 flex flex-wrap items-center justify-center gap-2">
              <Link
                href={`/authors/${other.username}`}
                className="inline-flex h-9 items-center gap-1.5 rounded-md border px-3 text-sm font-medium transition-colors hover:bg-accent"
              >
                <User className="h-4 w-4" aria-hidden="true" />
                {t("viewProfile", { defaultValue: "View profile" })}
              </Link>
              <Button
                variant="outline"
                size="sm"
                disabled={callDisabled}
                onClick={onVoiceCall}
                aria-label={t("voiceCall", { defaultValue: "Voice call" })}
              >
                <Phone className="h-4 w-4" aria-hidden="true" />
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={callDisabled}
                onClick={onVideoCall}
                aria-label={t("videoCall", { defaultValue: "Video call" })}
              >
                <Video className="h-4 w-4" aria-hidden="true" />
              </Button>
            </div>
          </div>

          {/* Settings */}
          <div className="space-y-4 border-b px-4 py-4">
            <p className="text-xs font-semibold uppercase text-muted-foreground">
              {t("conversationSettings", { defaultValue: "Conversation settings" })}
            </p>

            <div>
              <p className="mb-2 text-sm font-medium">
                {t("wallpaper", { defaultValue: "Wallpaper" })}
              </p>
              <div className="grid grid-cols-4 gap-2">
                {WALLPAPERS.map((w) => {
                  const active = settings.wallpaperId === w.id;
                  return (
                    <button
                      key={w.id}
                      type="button"
                      onClick={() => settings.setWallpaper(w.id)}
                      className={cn(
                        "relative h-12 overflow-hidden rounded-lg border-2 transition-all",
                        active
                          ? "border-primary ring-2 ring-primary/30"
                          : "border-border hover:border-primary/50",
                      )}
                      aria-label={t(`wallpaper_${w.id}`, { defaultValue: w.label })}
                      aria-pressed={active}
                    >
                      <span className={cn("absolute inset-0", w.className)} />
                      {active && (
                        <span className="absolute inset-0 flex items-center justify-center">
                          <Check className="h-4 w-4 text-primary" aria-hidden="true" />
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            <Switch
              label={t("messageSounds", { defaultValue: "Message sounds" })}
              checked={settings.soundsEnabled}
              onCheckedChange={settings.setSoundsEnabled}
            />
            <Switch
              label={t("notificationsEnabled", { defaultValue: "Notifications" })}
              checked={!muted}
              onCheckedChange={(v) => onToggleMute(!v)}
            />
          </div>

          {/* Shared content tabs */}
          <div className="px-4 py-4">
            <div className="mb-3 flex gap-1 rounded-lg bg-muted/50 p-1">
              {tabs.map((tb) => (
                <button
                  key={tb.id}
                  type="button"
                  onClick={() => setTab(tb.id)}
                  className={cn(
                    "flex-1 rounded-md px-2 py-1.5 text-xs font-medium transition-colors",
                    tab === tb.id
                      ? "bg-card text-foreground shadow-sm"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {tb.label}
                  <span className="ms-1 tabular-nums opacity-60">{tb.count}</span>
                </button>
              ))}
            </div>

            {tab === "media" &&
              (media.length === 0 ? (
                <p className="py-8 text-center text-sm text-muted-foreground">
                  {t("noMedia", { defaultValue: "No shared media yet" })}
                </p>
              ) : (
                <div className="grid grid-cols-3 gap-1.5">
                  {media.map((m, i) => (
                    <button
                      key={`${m.url}-${i}`}
                      type="button"
                      onClick={() => {
                        if (m.mediaType === "VIDEO") {
                          window.open(m.url, "_blank", "noopener,noreferrer");
                        } else {
                          setViewerIndex(images.indexOf(m.url));
                          setViewerOpen(true);
                        }
                      }}
                      className="relative aspect-square overflow-hidden rounded-lg border bg-black/5 transition-opacity hover:opacity-85"
                    >
                      {m.mediaType === "VIDEO" ? (
                        <>
                          <video
                            src={m.url}
                            muted
                            preload="metadata"
                            className="h-full w-full object-cover"
                          />
                          <span className="absolute inset-0 flex items-center justify-center bg-black/30">
                            <Play className="h-5 w-5 text-white" aria-hidden="true" />
                          </span>
                        </>
                      ) : (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={m.url} alt="" className="h-full w-full object-cover" />
                      )}
                    </button>
                  ))}
                </div>
              ))}

            {tab === "links" &&
              (links.length === 0 ? (
                <p className="py-8 text-center text-sm text-muted-foreground">
                  {t("noLinks", { defaultValue: "No shared links yet" })}
                </p>
              ) : (
                <ul className="space-y-1.5">
                  {links.map((url) => {
                    let host = url;
                    try {
                      host = new URL(url).hostname;
                    } catch {
                      /* keep raw */
                    }
                    return (
                      <li key={url}>
                        <a
                          href={url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex items-center gap-2.5 rounded-lg border p-2.5 transition-colors hover:bg-accent"
                        >
                          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                            <Globe className="h-4 w-4" aria-hidden="true" />
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-xs font-medium">{host}</span>
                            <span className="block truncate text-[11px] text-muted-foreground">
                              {url}
                            </span>
                          </span>
                          <ExternalLink
                            className="h-3.5 w-3.5 shrink-0 text-muted-foreground"
                            aria-hidden="true"
                          />
                        </a>
                      </li>
                    );
                  })}
                </ul>
              ))}

            {tab === "files" && (
              <div className="flex flex-col items-center gap-2 py-8 text-center">
                <FileText className="h-8 w-8 text-muted-foreground/50" aria-hidden="true" />
                <p className="text-sm text-muted-foreground">
                  {t("noFiles", { defaultValue: "No shared files yet" })}
                </p>
              </div>
            )}
          </div>
        </div>
      </aside>

      <MediaViewer
        images={images}
        initialIndex={Math.max(0, viewerIndex)}
        open={viewerOpen}
        onClose={() => setViewerOpen(false)}
      />
    </div>
  );
}
