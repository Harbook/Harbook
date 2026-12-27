"use client";

import { useQuery } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { Eye, Image as ImageIcon } from "lucide-react";
import { api } from "@/lib/api-client";
import { useRouter } from "@/i18n/navigation";
import { Avatar } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown";
import { MediaViewer } from "@/components/shared/media-viewer";
import { cn } from "@/lib/utils";
import { useMediaViewerParam } from "@/hooks/use-media-viewer-param";

interface ProfileStory {
  id: string;
  mediaType: string;
  mediaUrl: string;
  backgroundColor: string | null;
  textOverlay: string | null;
  textPosX: number;
  textPosY: number;
  textScale: number;
  textRotation: number;
  createdAt: string;
  expiresAt: string;
  viewed: boolean;
  author: { id: string; username: string; name: string | null; avatarUrl: string | null };
}

interface ProfileStoryRingProps {
  username: string;
  avatarUrl: string | null;
  name: string;
  size?: "md" | "lg" | "xl";
  className?: string;
}

/**
 * Avatar with a story ring shown on an author's profile page.
 * - Gradient ring when the author has unviewed stories
 * - Solid muted ring when all stories are viewed
 * - No ring when there are no active stories
 *
 * Clicking behavior:
 * - Has active stories: opens a menu (View story / View profile picture)
 * - No active stories: opens the profile picture directly in a lightbox
 *
 * Story viewing navigates to /stories/[id] so the browser Back button
 * returns to this profile page instead of leaving the app.
 */
export function ProfileStoryRing({
  username,
  avatarUrl,
  name,
  size = "xl",
  className,
}: ProfileStoryRingProps) {
  const t = useTranslations("social");
  const router = useRouter();
  // Scope the MediaViewer param to this specific profile so it never
  // collides with PostCard viewers rendered further down the page.
  const mediaViewer = useMediaViewerParam(`profile:${username}`);

  // CHANGE (db-load): same 24-hour reasoning as the tray. A profile page left
  // open no longer wakes the database every minute.
  const storiesQuery = useQuery({
    queryKey: ["stories", "profile", username],
    queryFn: () =>
      api.get<{ stories: ProfileStory[] }>(`/profiles/${username}/stories`).then((d) => d.stories),
    staleTime: 2 * 60_000,
    refetchInterval: 5 * 60_000,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: false,
  });

  const stories = storiesQuery.data ?? [];
  const hasStories = stories.length > 0;
  const hasUnviewed = stories.some((s) => !s.viewed);

  const ringClass = !hasStories
    ? ""
    : hasUnviewed
      ? "bg-gradient-to-tr from-[hsl(var(--amber))] via-[hsl(var(--vermillion))] to-[hsl(var(--teal))] p-[3px]"
      : "bg-muted p-[3px]";

  const triggerClasses = cn(
    "relative shrink-0 rounded-full transition-transform hover:scale-105 active:scale-95",
    ringClass,
    className,
  );

  const avatarInner = (
    <span className="flex items-center justify-center overflow-hidden rounded-full bg-card ring-2 ring-card">
      <Avatar src={avatarUrl} name={name} size={size} />
    </span>
  );

  const openStory = () => {
    // Prefer the first unviewed story, fall back to the oldest one.
    const target = stories.find((s) => !s.viewed) ?? stories[0];
    if (!target) return;
    router.push(`/stories/${target.id}`);
  };

  // No active stories: clicking opens the profile picture directly
  if (!hasStories) {
    return (
      <>
        <button
          type="button"
          className={triggerClasses}
          aria-label={name}
          disabled={!avatarUrl}
          onClick={() => {
            if (avatarUrl) mediaViewer.openAt(0);
          }}
        >
          {avatarInner}
        </button>

        <MediaViewer
          images={avatarUrl ? [avatarUrl] : []}
          initialIndex={0}
          open={mediaViewer.open}
          onClose={mediaViewer.close}
        />
      </>
    );
  }

  // Has active stories: clicking opens a menu
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            className={triggerClasses}
            aria-label={t("viewStory", { defaultValue: "View story" })}
          >
            {avatarInner}
          </button>
        </DropdownMenuTrigger>

        <DropdownMenuContent align="start">
          <DropdownMenuItem onClick={openStory}>
            <Eye className="me-2 h-4 w-4" aria-hidden="true" />
            {t("viewStory", { defaultValue: "View story" })}
          </DropdownMenuItem>
          {avatarUrl && (
            <DropdownMenuItem onClick={() => mediaViewer.openAt(0)}>
              <ImageIcon className="me-2 h-4 w-4" aria-hidden="true" />
              {t("viewProfilePicture", { defaultValue: "View profile picture" })}
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>

      <MediaViewer
        images={avatarUrl ? [avatarUrl] : []}
        initialIndex={0}
        open={mediaViewer.open}
        onClose={mediaViewer.close}
      />
    </>
  );
}