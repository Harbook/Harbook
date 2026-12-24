"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { ChevronLeft, ChevronRight, X, Send, Pause, Music, VolumeX } from "lucide-react";
import { useTranslations, useLocale } from "next-intl";
import { api, ApiClientError } from "@/lib/api-client";
import { useAuth } from "@/hooks/use-auth";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatRelativeTime } from "@/lib/format";
import { Link } from "@/i18n/navigation";
import { StoryOwnerPanel } from "@/components/stories/story-owner-panel";
import { StoryEditDialog } from "@/components/stories/story-edit-dialog";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { storyMusic } from "@/lib/story-music";
import {
  STORY_FONTS,
  STORY_FILTERS,
  STORY_ANIMATIONS,
  DEFAULT_TEXT_COLOR,
  sanitizeStickers,
  type StorySticker,
} from "@/config/story-studio";
import { cn } from "@/lib/utils";
import "./story-studio.css";

interface StoryData {
  id: string;
  mediaType: string;
  mediaUrl: string;
  backgroundColor: string | null;
  textOverlay: string | null;
  textPosX: number;
  visibility?: string;
  textPosY: number;
  textScale: number;
  textRotation: number;
  textColor?: string | null;
  textFont?: string | null;
  musicTrack?: string | null;
  mediaFilter?: string | null;
  mediaAnimation?: string | null;
  stickers?: StorySticker[];
  createdAt: string;
  expiresAt: string;
  viewed: boolean;
}

interface StoryViewerProps {
  stories: StoryData[];
  author: { id: string; username: string; name: string | null; avatarUrl: string | null };
  initialIndex?: number;
  onClose(): void;
}

const STORY_DURATION_MS = 5_000;
const REACTIONS = ["❤️", "🔥", "👏", "😂", "😮", "😢", "🎉", "💯"];

export function StoryViewer({ stories, author, initialIndex = 0, onClose }: StoryViewerProps) {
  const { user } = useAuth();
  const locale = useLocale();
  const t = useTranslations("social");
  const tRoot = useTranslations();
  const toast = useToast();
  const queryClient = useQueryClient();

  const [currentIndex, setCurrentIndex] = useState(initialIndex);
  const [progress, setProgress] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [replyText, setReplyText] = useState("");
  const [showReactions, setShowReactions] = useState(false);
  const [isHoldPaused, setIsHoldPaused] = useState(false);
  const [editingStory, setEditingStory] = useState(false);

  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const startTimeRef = useRef<number>(Date.now());
  const elapsedBeforePauseRef = useRef<number>(0);
  const containerRef = useRef<HTMLDivElement>(null);

  const current = stories[currentIndex];
  const isOwn = user?.id === author.id;
  const paused = isPaused || isHoldPaused;

  // CHANGE (story-studio): music mute state (persisted, observable).
  const musicMuted = useSyncExternalStore(
    storyMusic.subscribeMuted,
    storyMusic.getMuted,
    () => false,
  );
  const [musicMounted, setMusicMounted] = useState(false);
  useEffect(() => {
    setMusicMounted(true);
    storyMusic.installUnlock();
  }, []);

  // CHANGE (story-studio): play the story's generated track while it shows.
  // Restarts the loop on resume-from-pause (deterministic track, so musically
  // consistent). Stops on story change, close and unmount.
  useEffect(() => {
    const track = current?.musicTrack;
    if (track && !paused && !musicMuted) storyMusic.start(track);
    else storyMusic.stop();
    return () => storyMusic.stop();
  }, [current?.id, current?.musicTrack, paused, musicMuted]);

  const currentStoryId = current?.id;
  useEffect(() => {
    if (!currentStoryId || !user || isOwn) return;
    api.post(`/stories/${currentStoryId}/view`, {}).catch(() => undefined);
  }, [currentStoryId, user, isOwn]);

  useEffect(() => {
    if (paused || !current) {
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
      return;
    }
    startTimeRef.current = Date.now();
    elapsedBeforePauseRef.current = 0;
    setProgress(0);
    timerRef.current = setInterval(() => {
      const elapsed = elapsedBeforePauseRef.current + (Date.now() - startTimeRef.current);
      const pct = Math.min((elapsed / STORY_DURATION_MS) * 100, 100);
      setProgress(pct);
      if (pct >= 100) {
        setCurrentIndex((prev) => {
          if (prev < stories.length - 1) return prev + 1;
          onClose();
          return prev;
        });
      }
    }, 30);
    return () => {
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [currentIndex, paused, current, stories.length, onClose]);

  useEffect(() => {
    if (paused && timerRef.current) {
      elapsedBeforePauseRef.current += Date.now() - startTimeRef.current;
    } else if (!paused) {
      startTimeRef.current = Date.now();
    }
  }, [paused]);

  const goNext = useCallback(() => {
    if (currentIndex < stories.length - 1) setCurrentIndex((prev) => prev + 1);
    else onClose();
  }, [currentIndex, stories.length, onClose]);

  const goPrev = useCallback(() => {
    if (currentIndex > 0) setCurrentIndex((prev) => prev - 1);
  }, [currentIndex]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      switch (e.key) {
        case "Escape":
          onClose();
          break;
        case "ArrowRight":
          goNext();
          break;
        case "ArrowLeft":
          goPrev();
          break;
        case " ":
          e.preventDefault();
          setIsPaused((prev) => !prev);
          break;
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [goNext, goPrev, onClose]);

  useEffect(() => {
    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = originalOverflow;
    };
  }, []);

  const sendReaction = (emoji: string) => {
    if (!current || !user) return;
    api.post(`/stories/${current.id}/react`, { emoji }).catch(() => undefined);
    setShowReactions(false);
  };

  const replyMutation = useMutation({
    mutationFn: ({ storyId, body }: { storyId: string; body: string }) =>
      api.post<{ conversationId: string; messageId: string }>(`/stories/${storyId}/reply`, {
        body,
      }),
    onSuccess: () => {
      toast.success(t("replySent", { defaultValue: "Reply sent" }));
      setReplyText("");
      void queryClient.invalidateQueries({ queryKey: ["messages"] });
    },
    onError: (error) => {
      toast.error(
        tRoot("errors.generic"),
        error instanceof ApiClientError ? error.message : undefined,
      );
    },
  });

  const sendReply = () => {
    if (!replyText.trim() || !current || !user || isOwn) return;
    replyMutation.mutate({ storyId: current.id, body: replyText.trim() });
  };

  const handleTap = (e: React.MouseEvent) => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return;
    const x = e.clientX - rect.left;
    const widthPercent = (x / rect.width) * 100;
    if (widthPercent < 30) goPrev();
    else if (widthPercent > 70) goNext();
    else setIsPaused((prev) => !prev);
  };

  if (!current) return null;

  // CHANGE (story-studio): resolve creative presets for the current story.
  const font = STORY_FONTS.find((f) => f.id === current.textFont) ?? STORY_FONTS[0]!;
  const filterCss = STORY_FILTERS.find((f) => f.id === current.mediaFilter)?.css ?? "none";
  const animClass =
    current.mediaType === "IMAGE"
      ? (STORY_ANIMATIONS.find((a) => a.id === current.mediaAnimation)?.className ?? "")
      : "";
  const stickers = sanitizeStickers(current.stickers);
  const showMusicToggle = Boolean(current.musicTrack) && musicMounted;

  return (
    <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-black">
      <div
        ref={containerRef}
        className="relative flex h-full w-full max-w-[440px] flex-col overflow-hidden bg-black sm:h-[90vh] sm:rounded-2xl"
        onClick={handleTap}
        onPointerDown={() => setIsHoldPaused(true)}
        onPointerUp={() => setIsHoldPaused(false)}
        onPointerLeave={() => setIsHoldPaused(false)}
      >
        {/* Progress bars */}
        <div className="absolute end-0 start-0 top-0 z-20 flex gap-1 p-2">
          {stories.map((_, i) => (
            <div key={i} className="h-0.5 flex-1 overflow-hidden rounded-full bg-white/30">
              <div
                className="h-full rounded-full bg-white transition-[width] duration-100"
                style={{
                  width: i < currentIndex ? "100%" : i === currentIndex ? `${progress}%` : "0%",
                }}
              />
            </div>
          ))}
        </div>

        {/* Header */}
        <div className="absolute end-0 start-0 top-5 z-20 flex items-center gap-3 px-4 pt-2">
          <Link href={`/authors/${author.username}`} onClick={onClose}>
            <Avatar src={author.avatarUrl} name={author.name ?? author.username} size="sm" />
          </Link>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold text-white">
              {author.name ?? author.username}
            </p>
            <p className="text-[10px] text-white/60">
              {formatRelativeTime(current.createdAt, locale)}
            </p>
          </div>

          {/* CHANGE (story-studio): visible music mute — silences story tracks. */}
          {showMusicToggle && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                storyMusic.setMuted(!musicMuted);
              }}
              className="rounded-full bg-white/15 p-1.5 text-white transition-colors hover:bg-white/25"
              aria-label={
                musicMuted
                  ? t("unmuteStoryMusic", { defaultValue: "Unmute story music" })
                  : t("muteStoryMusic", { defaultValue: "Mute story music" })
              }
              aria-pressed={musicMuted}
            >
              {musicMuted ? (
                <VolumeX className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Music className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          )}

          {paused && (
            <div className="rounded-full bg-white/20 p-1.5">
              <Pause className="h-4 w-4 text-white" aria-hidden="true" />
            </div>
          )}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onClose();
            }}
            className="rounded-full p-1.5 text-white/80 transition-colors hover:bg-white/20"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {/* Media */}
        <div
          className="flex flex-1 items-center justify-center overflow-hidden"
          style={{ background: current.backgroundColor ?? "#000" }}
        >
          {current.mediaType === "VIDEO" ? (
            <video
              src={current.mediaUrl}
              autoPlay
              muted={!isOwn}
              loop
              playsInline
              className="max-h-full max-w-full object-contain"
              style={{ filter: filterCss }}
              onPause={() => !isOwn && setIsPaused(true)}
              onPlay={() => !isOwn && setIsPaused(false)}
            />
          ) : (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              key={`${current.id}-${current.mediaAnimation ?? "none"}`}
              src={current.mediaUrl}
              alt=""
              className={cn("max-h-full max-w-full object-contain", animClass)}
              style={{ filter: filterCss }}
            />
          )}

          {current.textOverlay && (
            <p
              className={cn(
                "pointer-events-none absolute max-w-[90%] whitespace-pre-wrap text-center text-lg font-semibold drop-shadow-lg",
                font.className,
              )}
              style={{
                left: `${current.textPosX}%`,
                top: `${current.textPosY}%`,
                transform: `translate(-50%, -50%) scale(${current.textScale}) rotate(${current.textRotation}deg)`,
                transformOrigin: "center",
                color: current.textColor ?? DEFAULT_TEXT_COLOR,
                ...(font.style ?? {}),
              }}
            >
              {current.textOverlay}
            </p>
          )}

          {/* CHANGE (story-studio): emoji stickers render exactly where the
              composer placed them; never intercept tap navigation. */}
          {stickers.map((s, i) => (
            <span
              key={`${s.emoji}-${i}`}
              className="pointer-events-none absolute text-4xl leading-none"
              style={{
                left: `${s.x}%`,
                top: `${s.y}%`,
                transform: `translate(-50%, -50%) scale(${s.scale}) rotate(${s.rotation}deg)`,
                transformOrigin: "center",
              }}
            >
              {s.emoji}
            </span>
          ))}
        </div>

        {/* Bottom bar */}
        <div
          className="absolute bottom-0 end-0 start-0 z-20 flex items-center gap-2 p-4"
          onClick={(e) => e.stopPropagation()}
        >
          {isOwn ? (
            <StoryOwnerPanel
              storyId={current.id}
              onDeleted={onClose}
              onEdit={() => setEditingStory(true)}
            />
          ) : (
            <>
              <Input
                value={replyText}
                onChange={(e) => setReplyText(e.target.value)}
                placeholder={t("replyPlaceholder", { defaultValue: "Reply..." })}
                className="flex-1 border-white/20 bg-white/10 text-white placeholder:text-white/50"
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    sendReply();
                  }
                }}
              />
              <div className="relative">
                <Button
                  variant="ghost"
                  size="icon"
                  className="text-white hover:bg-white/20"
                  onClick={() => setShowReactions((v) => !v)}
                >
                  <span className="text-lg">😊</span>
                </Button>
                {showReactions && (
                  <div className="absolute bottom-12 end-0 flex gap-1 rounded-full bg-card p-2 shadow-xl animate-in slide-in-from-bottom-2">
                    {REACTIONS.map((emoji) => (
                      <button
                        key={emoji}
                        type="button"
                        onClick={() => sendReaction(emoji)}
                        className="text-xl transition-transform hover:scale-125 active:scale-95"
                      >
                        {emoji}
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <Button
                variant="ghost"
                size="icon"
                className="text-white hover:bg-white/20"
                onClick={sendReply}
                disabled={!replyText.trim() || replyMutation.isPending}
              >
                <Send className="h-4 w-4" aria-hidden="true" />
              </Button>
            </>
          )}
        </div>

        {currentIndex > 0 && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              goPrev();
            }}
            className="absolute start-2 top-1/2 z-20 -translate-y-1/2 rounded-full bg-black/40 p-2 text-white opacity-0 transition-opacity hover:bg-black/60 sm:opacity-100"
            aria-label="Previous story"
          >
            <ChevronLeft className="h-5 w-5 rtl:rotate-180" aria-hidden="true" />
          </button>
        )}
        {currentIndex < stories.length - 1 && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              goNext();
            }}
            className="absolute end-2 top-1/2 z-20 -translate-y-1/2 rounded-full bg-black/40 p-2 text-white opacity-0 transition-opacity hover:bg-black/60 sm:opacity-100"
            aria-label="Next story"
          >
            <ChevronRight className="h-5 w-5 rtl:rotate-180" aria-hidden="true" />
          </button>
        )}

        {editingStory && current && (
          <StoryEditDialog
            storyId={current.id}
            initialText={current.textOverlay}
            initialVisibility={
              (current.visibility as "PUBLIC" | "FOLLOWERS" | "PRIVATE") ?? "FOLLOWERS"
            }
            onClose={() => setEditingStory(false)}
            onSaved={() => setEditingStory(false)}
          />
        )}
      </div>
    </div>
  );
}
