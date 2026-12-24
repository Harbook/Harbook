"use client";

import { useQuery } from "@tanstack/react-query";
import { useRouter } from "@/i18n/navigation";
import { api } from "@/lib/api-client";
import { StoryViewer } from "@/components/stories/story-viewer";

interface StoryData {
  id: string;
  mediaType: string;
  mediaUrl: string;
  backgroundColor: string | null;
  textOverlay: string | null;
  textPosX: number;
  textPosY: number;
  visibility?: string;
  textScale: number;
  textRotation: number;
  textColor?: string | null;
  textFont?: string | null;
  musicTrack?: string | null;
  mediaFilter?: string | null;
  mediaAnimation?: string | null;
  stickers?: Array<{ emoji: string; x: number; y: number; scale: number; rotation: number }>;
  createdAt: string;
  expiresAt: string;
  viewed: boolean;
}

interface StoryPayload {
  story: StoryData;
  author: { id: string; username: string; name: string | null; avatarUrl: string | null };
  siblings: StoryData[];
  index: number;
}

interface StoryViewerModalProps {
  storyId: string;
}

/**
 * URL-driven story viewer.
 * Reads `storyId` from the route, fetches the author + sibling stories,
 * opens StoryViewer starting at the requested story, and closes back to
 * the previous page (browser back) or to /posts as a fallback.
 */
export function StoryViewerModal({ storyId }: StoryViewerModalProps) {
  const router = useRouter();

  const query = useQuery({
    queryKey: ["stories", "open", storyId],
    queryFn: () => api.get<StoryPayload>(`/stories/${storyId}/open`),
    staleTime: 10_000,
  });

  const close = () => {
    if (typeof window !== "undefined" && window.history.length > 1) {
      router.back();
    } else {
      router.replace("/posts");
    }
  };

  if (query.isLoading) {
    return (
      <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-black">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-white/30 border-t-white" />
      </div>
    );
  }

  if (query.isError || !query.data) {
    close();
    return null;
  }

  const { author, siblings, index } = query.data;

  return (
    <StoryViewer
      stories={siblings}
      author={author}
      initialIndex={index}
      onClose={close}
    />
  );
}