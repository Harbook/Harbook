"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, X, Send, Pause } from "lucide-react";
import { useTranslations } from "next-intl";
import { api } from "@/lib/api-client";
import { useAuth } from "@/hooks/use-auth";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatRelativeTime } from "@/lib/format";
import { useLocale } from "next-intl";
import { Link } from "@/i18n/navigation";
import { StoryOwnerPanel } from "@/components/stories/story-owner-panel";
import { StoryEditDialog } from "@/components/stories/story-edit-dialog";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ApiClientError } from "@/lib/api-client";
import { useToast } from "@/hooks/use-toast";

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

/** Duration each story is displayed before auto-advancing. */
const STORY_DURATION_MS = 5_000;

/** Quick reaction emojis. */
const REACTIONS = ["❤️", "🔥", "👏", "😂", "😮", "😢", "🎉", "💯"];

/**
 * Full-screen story viewer with auto-advance, progress bars, and reactions.
 * Inspired by Instagram Stories UX.
 */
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

  // Mark story as viewed when its id changes (not when the array re-renders)
  const currentStoryId = current?.id;
  useEffect(() => {
    if (!currentStoryId || !user || isOwn) return;
    api.post(`/stories/${currentStoryId}/view`, {}).catch(() => {
      // Silently fail - viewing is not critical
    });
  }, [currentStoryId, user, isOwn]);

  // Auto-advance timer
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
          if (prev < stories.length - 1) {
            return prev + 1;
          }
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

  // Handle pause - save elapsed time
  useEffect(() => {
    if (paused && timerRef.current) {
      elapsedBeforePauseRef.current += Date.now() - startTimeRef.current;
    } else if (!paused) {
      startTimeRef.current = Date.now();
    }
  }, [paused]);

  const goNext = useCallback(() => {
    if (currentIndex < stories.length - 1) {
      setCurrentIndex((prev) => prev + 1);
    } else {
      onClose();
    }
  }, [currentIndex, stories.length, onClose]);

  const goPrev = useCallback(() => {
    if (currentIndex > 0) {
      setCurrentIndex((prev) => prev - 1);
    }
  }, [currentIndex]);

  // Keyboard navigation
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

  // Lock body scroll
  useEffect(() => {
    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = originalOverflow;
    };
  }, []);

  const sendReaction = (emoji: string) => {
    if (!current || !user) return;
    api.post(`/stories/${current.id}/react`, { emoji }).catch(() => {
      // Silently fail
    });
    setShowReactions(false);
  };

  const replyMutation = useMutation({
    mutationFn: ({ storyId, body }: { storyId: string; body: string }) =>
      api.post<{ conversationId: string; messageId: string }>(
        `/stories/${storyId}/reply`,
        { body },
      ),
    onSuccess: () => {
      toast.success(t("replySent", { defaultValue: "Reply sent" }));
      setReplyText("");
      // The conversation list and any open thread will refresh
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

  // Tap zones
  const handleTap = (e: React.MouseEvent) => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return;

    const x = e.clientX - rect.left;
    const widthPercent = (x / rect.width) * 100;

    if (widthPercent < 30) {
      goPrev();
    } else if (widthPercent > 70) {
      goNext();
    } else {
      setIsPaused((prev) => !prev);
    }
  };

  const handlePointerDown = () => {
    setIsHoldPaused(true);
  };

  const handlePointerUp = () => {
    setIsHoldPaused(false);
  };

  if (!current) return null;

  return (
    <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-black">
      <div
        ref={containerRef}
        className="relative flex h-full w-full max-w-[440px] flex-col overflow-hidden bg-black sm:h-[90vh] sm:rounded-2xl"
        onClick={handleTap}
        onPointerDown={handlePointerDown}
        onPointerUp={handlePointerUp}
        onPointerLeave={handlePointerUp}
      >
        {/* Progress bars */}
        <div className="absolute start-0 end-0 top-0 z-20 flex gap-1 p-2">
          {stories.map((_, i) => (
            <div key={i} className="h-0.5 flex-1 overflow-hidden rounded-full bg-white/30">
              <div
                className="h-full rounded-full bg-white transition-[width] duration-100"
                style={{
                  width:
                    i < currentIndex
                      ? "100%"
                      : i === currentIndex
                        ? `${progress}%`
                        : "0%",
                }}
              />
            </div>
          ))}
        </div>

        {/* Header */}
        <div className="absolute start-0 end-0 top-5 z-20 flex items-center gap-3 px-4 pt-2">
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
          className="flex flex-1 items-center justify-center"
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
              onPause={() => !isOwn && setIsPaused(true)}
              onPlay={() => !isOwn && setIsPaused(false)}
            />
          ) : (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={current.mediaUrl}
              alt=""
              className="max-h-full max-w-full object-contain"
            />
          )}

          {current.textOverlay && (
            <p
              className="pointer-events-none absolute max-w-[90%] -translate-x-1/2 -translate-y-1/2 whitespace-pre-wrap text-center text-lg font-semibold text-white drop-shadow-lg"
              style={{
                left: `${current.textPosX}%`,
                top: `${current.textPosY}%`,
                transform: `translate(-50%, -50%) scale(${current.textScale}) rotate(${current.textRotation}deg)`,
                transformOrigin: "center",
              }}
            >
              {current.textOverlay}
            </p>
          )}
        </div>

        {/* Bottom bar */}
        <div
          className="absolute start-0 end-0 bottom-0 z-20 flex items-center gap-2 p-4"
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

        {/* Navigation arrows */}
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
            onSaved={() => {
              setEditingStory(false);
              // Refetch will happen via query invalidation inside the dialog
            }}
          />
        )}    
      </div>
    </div>
  );
}