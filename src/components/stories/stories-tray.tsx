"use client";

import { useRef, useState, useCallback } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { ChevronLeft, ChevronRight, LayoutGrid } from "lucide-react";
import { api } from "@/lib/api-client";
import { Link, useRouter } from "@/i18n/navigation";
import { useAuth } from "@/hooks/use-auth";
import { StoryRing } from "@/components/stories/story-ring";
import { StoryComposer } from "@/components/stories/story-composer";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { useMediaQuery, BREAKPOINTS } from "@/hooks/use-media-query";
import type { StorySticker } from "@/config/story-studio";

interface StoryAuthorGroup {
  author: { id: string; username: string; name: string | null; avatarUrl: string | null };
  stories: Array<{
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
  }>;
  hasUnviewed: boolean;
}

const TRAY_KEY = ["stories", "tray"] as const;

export function StoriesTray() {
  const t = useTranslations("social");
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const router = useRouter();
  const scrollRef = useRef<HTMLDivElement>(null);
  const [composerOpen, setComposerOpen] = useState(false);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);
  const isMobile = useMediaQuery(BREAKPOINTS.mobile);

  // CHANGE (db-load): stories live for 24 HOURS — polling them every 60s was
  // 60× more often than the content can meaningfully change, and it kept the
  // database awake on every /posts visit. 5 minutes + instant invalidation on
  // publish (already wired below) is imperceptible and ~5× cheaper.
  const tray = useQuery({
    queryKey: TRAY_KEY,
    queryFn: () => api.get<{ items: StoryAuthorGroup[] }>("/stories").then((d) => d.items),
    enabled: Boolean(user),
    staleTime: 2 * 60_000,
    refetchInterval: 5 * 60_000,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: false,
  });

  const updateScrollButtons = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    setCanScrollLeft(el.scrollLeft > 0);
    setCanScrollRight(el.scrollLeft < el.scrollWidth - el.clientWidth - 10);
  }, []);

  const scrollBy = (direction: "left" | "right") => {
    const el = scrollRef.current;
    if (!el) return;
    const scrollAmount = el.clientWidth * 0.8;
    el.scrollBy({ left: direction === "left" ? -scrollAmount : scrollAmount, behavior: "smooth" });
  };

  if (!user) return null;

  const openStory = (group: StoryAuthorGroup) => {
    const target = group.stories.find((s) => !s.viewed) ?? group.stories[0];
    if (!target) return;
    router.push(`/stories/${target.id}`);
  };

  const groups = tray.data ?? [];
  const ownGroup = groups.find((g) => g.author.id === user.id);
  const otherGroups = groups.filter((g) => g.author.id !== user.id);
  const hasUnviewedStories = groups.some((g) => g.hasUnviewed);

  return (
    <>
      <div className="ink-card relative border-b">
        {canScrollLeft && !isMobile && (
          <button type="button" onClick={() => scrollBy("left")}
            className="absolute start-0 top-1/2 z-10 -translate-y-1/2 rounded-full bg-card/90 p-1.5 shadow-md backdrop-blur-sm transition-all hover:bg-card"
            aria-label="Scroll left">
            <ChevronLeft className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
          </button>
        )}

        <div ref={scrollRef} className="no-scrollbar flex gap-4 overflow-x-auto px-4 py-4" onScroll={updateScrollButtons}>
          {/* Own slot — CHANGE (story-studio): avatar opens the viewer when a
              story exists; the permanent + badge ALWAYS opens the composer. */}
          <div className="flex shrink-0 flex-col items-center gap-1.5">
            <StoryRing
              avatarUrl={user.avatarUrl}
              name={user.name ?? user.username}
              hasUnviewed={ownGroup?.hasUnviewed ?? false}
              hasStories={Boolean(ownGroup)}
              isOwn
              onAdd={() => setComposerOpen(true)}
              onClick={() => (ownGroup ? openStory(ownGroup) : setComposerOpen(true))}
            />
            <span className="w-16 truncate text-center text-[10px] text-muted-foreground">
              {ownGroup ? t("yourStory", { defaultValue: "Your story" }) : t("addStory", { defaultValue: "Add story" })}
            </span>
          </div>

          {otherGroups.length > 0 && <div className="mx-1 h-16 w-px shrink-0 self-center bg-border" />}

          {tray.isLoading && (
            <>
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="flex shrink-0 flex-col items-center gap-1.5">
                  <Skeleton className="h-16 w-16 rounded-full" />
                  <Skeleton className="h-2.5 w-14 rounded" />
                </div>
              ))}
            </>
          )}

          {tray.isError && (
            <div className="flex items-center gap-2 px-4">
              <p className="text-xs text-destructive">{t("storiesLoadError", { defaultValue: "Could not load stories" })}</p>
              <Button variant="ghost" size="sm" onClick={() => tray.refetch()}>
                {t("retry", { defaultValue: "Retry" })}
              </Button>
            </div>
          )}

          {!tray.isLoading && otherGroups.map((group) => (
            <div key={group.author.id} className="flex shrink-0 flex-col items-center gap-1.5">
              <StoryRing
                avatarUrl={group.author.avatarUrl}
                name={group.author.name ?? group.author.username}
                hasUnviewed={group.hasUnviewed}
                onClick={() => openStory(group)}
              />
              <span className="w-16 truncate text-center text-[10px] text-muted-foreground">
                {group.author.name ?? group.author.username}
              </span>
            </div>
          ))}

          {!tray.isLoading && otherGroups.length === 0 && !ownGroup && (
            <div className="flex items-center gap-3 px-4 py-2">
              <p className="text-xs text-muted-foreground">
                {t("noStoriesYet", { defaultValue: "Follow people to see their stories here" })}
              </p>
            </div>
          )}

          {/* CHANGE (story-studio): entry point to the dedicated stories page. */}
          <Link
            href="/stories"
            className="flex shrink-0 flex-col items-center gap-1.5 self-start"
            aria-label={t("allStories", { defaultValue: "All stories" })}
          >
            <span className="flex h-16 w-16 items-center justify-center rounded-full border-2 border-dashed border-primary/40 text-primary transition-colors hover:bg-primary/5">
              <LayoutGrid className="h-5 w-5" aria-hidden="true" />
            </span>
            <span className="w-16 truncate text-center text-[10px] font-medium text-primary">
              {t("allStories", { defaultValue: "All stories" })}
            </span>
          </Link>
        </div>

        {canScrollRight && !isMobile && (
          <button type="button" onClick={() => scrollBy("right")}
            className="absolute end-0 top-1/2 z-10 -translate-y-1/2 rounded-full bg-card/90 p-1.5 shadow-md backdrop-blur-sm transition-all hover:bg-card"
            aria-label="Scroll right">
            <ChevronRight className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
          </button>
        )}

        {hasUnviewedStories && !tray.isLoading && (
          <div className="absolute end-4 top-2">
            <span className="flex h-2 w-2 rounded-full bg-[hsl(var(--teal))] animate-pulse" />
          </div>
        )}
      </div>

      {composerOpen && (
        <StoryComposer
          activeCount={ownGroup?.stories.length ?? 0}
          onClose={() => setComposerOpen(false)}
          onCreated={() => {
            setComposerOpen(false);
            void queryClient.invalidateQueries({ queryKey: TRAY_KEY });
          }}
        />
      )}
    </>
  );
}