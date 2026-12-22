"use client";

import { useEffect, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { Bookmark, Heart, Link2, MessageSquare } from "lucide-react";
import { api } from "@/lib/api-client";
import { useAuth } from "@/hooks/use-auth";
import { useToast } from "@/hooks/use-toast";
import { formatCompact } from "@/lib/format";
import { cn } from "@/lib/utils";

export interface EngagementBarProps {
  targetType: "ARTICLE" | "BOOK";
  targetId: string;
  initialLikeCount: number;
  initialCommentCount: number;
  /** Absolute or relative URL used by the share action. */
  shareUrl: string;
  shareTitle: string;
  /** Element id the comment button scrolls to. */
  commentsAnchor?: string;
  className?: string;
}

export function EngagementBar({
  targetType,
  targetId,
  initialLikeCount,
  initialCommentCount,
  shareUrl,
  shareTitle,
  commentsAnchor = "comments",
  className,
}: EngagementBarProps) {
  const t = useTranslations("engagement");
  const tCommon = useTranslations("common");
  const toast = useToast();
  const { user } = useAuth();
  const [mounted, setMounted] = useState(false);

  useEffect(() => setMounted(true), []);

  const [liked, setLiked] = useState(false);
  const [likeCount, setLikeCount] = useState(initialLikeCount);
  const [saved, setSaved] = useState(false);

  const likeState = useQuery({
    queryKey: ["likes", targetType, targetId],
    queryFn: () =>
      api.get<{ liked: boolean; likeCount: number }>("/likes", { query: { targetType, targetId } }),
    enabled: mounted,
    staleTime: 30_000,
  });

  const bookmarkState = useQuery({
    queryKey: ["bookmarks", "check", targetType, targetId],
    queryFn: () =>
      api.get<{ bookmarked: boolean }>("/bookmarks", {
        query: { check: true, targetType, targetId },
      }),
    enabled: mounted && Boolean(user),
    staleTime: 30_000,
  });

  useEffect(() => {
    if (likeState.data) {
      setLiked(likeState.data.liked);
      setLikeCount(likeState.data.likeCount);
    }
  }, [likeState.data]);

  useEffect(() => {
    if (bookmarkState.data) setSaved(bookmarkState.data.bookmarked);
  }, [bookmarkState.data]);

  const likeMutation = useMutation({
    mutationFn: (nextLiked: boolean) =>
      nextLiked
        ? api.post<{ liked: boolean }>("/likes", { targetType, targetId })
        : api.del<{ liked: boolean }>("/likes", { body: { targetType, targetId } }),
    onMutate: (nextLiked: boolean) => {
      const previous = { liked, count: likeCount };
      setLiked(nextLiked);
      setLikeCount((count) => (nextLiked ? count + 1 : Math.max(0, count - 1)));
      return previous;
    },
    onSuccess: (data) => {
      if (typeof data?.liked === "boolean") setLiked(data.liked);
    },
    onError: (_err, _vars, context) => {
      if (context) {
        setLiked(context.liked);
        setLikeCount(context.count);
      }
      toast.error(t("actionFailed"));
    },
  });

  const bookmarkMutation = useMutation({
    mutationFn: (nextSaved: boolean) =>
      nextSaved
        ? api.post("/bookmarks", { targetType, targetId })
        : api.del("/bookmarks", { body: { targetType, targetId } }),
    onMutate: (nextSaved: boolean) => {
      const previous = saved;
      setSaved(nextSaved);
      return previous;
    },
    onSuccess: (_data, nextSaved) =>
      toast.success(nextSaved ? t("savedToLibrary") : t("removedFromLibrary")),
    onError: (_err, _vars, previous) => {
      if (typeof previous === "boolean") setSaved(previous);
      toast.error(t("actionFailed"));
    },
  });

  const share = async () => {
    const absolute = shareUrl.startsWith("http")
      ? shareUrl
      : `${window.location.origin}${shareUrl}`;

    if (typeof navigator !== "undefined" && navigator.share) {
      try {
        await navigator.share({ title: shareTitle, url: absolute });
        return;
      } catch {
        // User dismissed the share sheet — fall through to clipboard.
      }
    }
    try {
      await navigator.clipboard.writeText(absolute);
      toast.success(t("linkCopied"));
    } catch {
      toast.error(t("actionFailed"));
    }
  };

  const scrollToComments = () => {
    const element = document.getElementById(commentsAnchor);
    if (element) element.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const requireAuth = (action: () => void) => () => {
    if (!user) {
      toast.info(t("loginRequired"));
      return;
    }
    action();
  };

  return (
    <div
      className={cn(
        "flex flex-wrap items-center gap-1 rounded-full border bg-card/80 p-1 backdrop-blur",
        className,
      )}
    >
      <button
        type="button"
        onClick={requireAuth(() => likeMutation.mutate(!liked))}
        disabled={likeMutation.isPending}
        aria-pressed={liked}
        className={cn(
          "inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-sm font-medium transition-colors",
          liked
            ? "bg-[hsl(var(--vermillion)/0.12)] text-[hsl(var(--vermillion))]"
            : "hover:bg-accent",
        )}
      >
        <Heart className={cn("h-4 w-4", liked && "fill-current")} aria-hidden="true" />
        <span className="tabular-nums">{formatCompact(likeCount)}</span>
        <span className="sr-only">{tCommon("like")}</span>
      </button>

      <button
        type="button"
        onClick={scrollToComments}
        className="inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-sm font-medium transition-colors hover:bg-accent"
      >
        <MessageSquare className="h-4 w-4" aria-hidden="true" />
        <span className="tabular-nums">{formatCompact(initialCommentCount)}</span>
        <span className="sr-only">{tCommon("comment")}</span>
      </button>

      <button
        type="button"
        onClick={requireAuth(() => bookmarkMutation.mutate(!saved))}
        disabled={bookmarkMutation.isPending}
        aria-pressed={saved}
        className={cn(
          "inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-sm font-medium transition-colors",
          saved ? "bg-[hsl(var(--amber)/0.16)] text-[hsl(var(--amber))]" : "hover:bg-accent",
        )}
      >
        <Bookmark className={cn("h-4 w-4", saved && "fill-current")} aria-hidden="true" />
        <span className="hidden sm:inline">{saved ? t("saved") : t("save")}</span>
      </button>

      <button
        type="button"
        onClick={() => void share()}
        className="inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-sm font-medium transition-colors hover:bg-accent"
      >
        <Link2 className="h-4 w-4" aria-hidden="true" />
        <span className="hidden sm:inline">{tCommon("share")}</span>
      </button>
    </div>
  );
}
