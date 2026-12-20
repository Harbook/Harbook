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
} from "@/components/ui/dropdown-menu";
import { StoryViewer } from "@/components/stories/story-viewer";
import { cn } from "@/lib/utils";

interface ProfileStory {
  id: string;
  mediaType: string;
  mediaUrl: string;
  backgroundColor: string | null;
  textOverlay: string | null;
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
 * Clicking opens a menu: "View story" or "View profile picture".
 */
export function ProfileStoryRing({
  username,
  avatarUrl,
  name,
  size = "xl",
  className,
}: ProfileStoryRingProps) {
  const t = useTranslations("social");
  const [viewerOpen, setViewerOpen] = useState(false);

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

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            className={cn(
              "relative shrink-0 rounded-full transition-transform hover:scale-105 active:scale-95",
              ringClass,
              className,
            )}
            aria-label={hasStories ? t("viewStory", { defaultValue: "View story" }) : name}
          >
            <span className="flex items-center justify-center overflow-hidden rounded-full bg-card ring-2 ring-card">
              <Avatar src={avatarUrl} name={name} size={size} />
            </span>
          </button>
        </DropdownMenuTrigger>

        <DropdownMenuContent align="start">
          {hasStories && (
            <DropdownMenuItem onClick={() => setViewerOpen(true)}>
              <Eye className="me-2 h-4 w-4" aria-hidden="true" />
              {t("viewStory", { defaultValue: "View story" })}
            </DropdownMenuItem>
          )}
          <DropdownMenuItem asChild>
            <a
              href={avatarUrl ?? undefined}
              target="_blank"
              rel="noopener noreferrer"
              className={!avatarUrl ? "pointer-events-none opacity-50" : undefined}
            >
              <ImageIcon className="me-2 h-4 w-4" aria-hidden="true" />
              {t("viewProfilePicture", { defaultValue: "View profile picture" })}
            </a>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      {viewerOpen && stories.length > 0 && (
        <StoryViewer
          stories={stories}
          author={stories[0]!.author}
          onClose={() => setViewerOpen(false)}
        />
      )}
    </>
  );
}
