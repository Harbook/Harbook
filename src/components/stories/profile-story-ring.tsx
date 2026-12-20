"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { Eye, Image as ImageIcon } from "lucide-react";
import { api } from "@/lib/api-client";
import { Avatar } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown";
import { StoryViewer } from "@/components/stories/story-viewer";
import { MediaViewer } from "@/components/shared/media-viewer";
import { cn } from "@/lib/utils";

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
 */
export function ProfileStoryRing({
  username,
  avatarUrl,
  name,
  size = "xl",
  className,
}: ProfileStoryRingProps) {
  const t = useTranslations("social");
  const [storyViewerOpen, setStoryViewerOpen] = useState(false);
  const [imageViewerOpen, setImageViewerOpen] = useState(false);

  const storiesQuery = useQuery({
    queryKey: ["stories", "profile", username],
    queryFn: () =>
      api.get<{ stories: ProfileStory[] }>(`/profiles/${username}/stories`).then((d) => d.stories),
    staleTime: 30_000,
    refetchInterval: 60_000,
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
            if (avatarUrl) setImageViewerOpen(true);
          }}
        >
          {avatarInner}
        </button>

        <MediaViewer
          images={avatarUrl ? [avatarUrl] : []}
          initialIndex={0}
          open={imageViewerOpen}
          onClose={() => setImageViewerOpen(false)}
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
          <DropdownMenuItem onClick={() => setStoryViewerOpen(true)}>
            <Eye className="me-2 h-4 w-4" aria-hidden="true" />
            {t("viewStory", { defaultValue: "View story" })}
          </DropdownMenuItem>
          {avatarUrl && (
            <DropdownMenuItem onClick={() => setImageViewerOpen(true)}>
              <ImageIcon className="me-2 h-4 w-4" aria-hidden="true" />
              {t("viewProfilePicture", { defaultValue: "View profile picture" })}
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>

      {storyViewerOpen && (
        <StoryViewer
          stories={stories}
          author={stories[0]!.author}
          onClose={() => setStoryViewerOpen(false)}
        />
      )}

      <MediaViewer
        images={avatarUrl ? [avatarUrl] : []}
        initialIndex={0}
        open={imageViewerOpen}
        onClose={() => setImageViewerOpen(false)}
      />
    </>
  );
}
