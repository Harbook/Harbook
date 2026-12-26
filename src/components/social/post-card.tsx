"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useLocale, useTranslations } from "next-intl";
import { Bookmark, Heart, MessageSquare, MoreHorizontal, Trash2 } from "lucide-react";
import { Link, usePathname, useRouter } from "@/i18n/navigation";
import { api, ApiClientError } from "@/lib/api-client";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { ShareMenu } from "@/components/shared/share-menu";
import { CommentList } from "@/components/social/comment-list";
import { MediaViewer } from "@/components/shared/media-viewer";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/use-auth";
import { formatRelativeTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useMediaViewerParam } from "@/hooks/use-media-viewer-param";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown";
export interface PostCardData {
  id: string;
  body: string;
  media?: unknown[];
  visibility: string;
  likeCount: number;
  commentCount: number;
  shareCount: number;
  publishedAt: string;
  author: { id: string; username: string; name: string | null; avatarUrl: string | null };
  article?: { id: string; slug: string; title: string } | null;
  book?: { id: string; slug: string; title: string } | null;
  viewerLiked: boolean;
}

export interface PostCardProps {
  post: PostCardData;
  onCommentsClick?(): void;
  defaultCommentsOpen?: boolean;
}

/**
 * Extracts image and video URLs from the media array.
 * Supports plain strings and objects with a `url` field.
 */
function extractMedia(media: unknown[] | undefined): { images: string[]; videos: string[] } {
  if (!Array.isArray(media)) return { images: [], videos: [] };
  const images: string[] = [];
  const videos: string[] = [];

  for (const item of media) {
    const raw =
      typeof item === "string"
        ? item
        : item && typeof item === "object" && "url" in item
          ? (item as { url?: unknown }).url
          : null;
    if (typeof raw !== "string") continue;
    const value = raw.trim();
    if (!value || !/^(https?:\/\/|\/)/i.test(value)) continue;

    if (/\.(mp4|webm|mov|avi)(\?|$)/i.test(value)) {
      videos.push(value);
    } else {
      images.push(value);
    }
  }

  return { images, videos };
}

export function PostCard({ post, onCommentsClick, defaultCommentsOpen = false }: PostCardProps) {
  const t = useTranslations("social");
  const tCommon = useTranslations("common");
  const tRoot = useTranslations();
  const locale = useLocale();
  const toast = useToast();
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const router = useRouter();
  const pathname = usePathname();

  const [deleteOpen, setDeleteOpen] = useState(false);
  const [showComments, setShowComments] = useState(defaultCommentsOpen);
  const [localLiked, setLocalLiked] = useState(post.viewerLiked);
  const [localLikeCount, setLocalLikeCount] = useState(post.likeCount);
  const [localShareCount, setLocalShareCount] = useState(post.shareCount);
  const [bookmarked, setBookmarked] = useState(false);
  const mediaViewer = useMediaViewerParam(`post:${post.id}`);
  const { images, videos } = extractMedia(post.media);

  const authorName = post.author.name ?? post.author.username;

  /**
   * CHANGE (seo): user-uploaded media had alt="" everywhere, so image search
   * saw the entire social graph as unlabelled pictures. Authors do not supply
   * alt text, so we generate an honest, contextual label (position + author)
   * instead of inventing a description of the pixels.
   */
  const imageAlt = (index: number) =>
    t("postImageAlt", {
      defaultValue: "Image {index} of {total} in {author}'s post",
      index: index + 1,
      total: images.length,
      author: authorName,
    });

  const videoLabel = t("postVideoAlt", {
    defaultValue: "Video shared by {author}",
    author: authorName,
  });

  const likeMutation = useMutation({
    mutationFn: (nextLiked: boolean): Promise<{ liked: boolean }> =>
      nextLiked
        ? api.post<{ liked: boolean }>(`/posts/${post.id}/like`, {})
        : api.del<{ liked: boolean }>(`/posts/${post.id}/like`),
    onMutate: (nextLiked: boolean) => {
      setLocalLiked(nextLiked);
      setLocalLikeCount((count) => (nextLiked ? count + 1 : Math.max(0, count - 1)));
    },
    onSuccess: (data) => {
      if (typeof data?.liked === "boolean") setLocalLiked(data.liked);
    },
    onError: (error) => {
      setLocalLiked(post.viewerLiked);
      setLocalLikeCount(post.likeCount);
      toast.error(
        tRoot("errors.generic"),
        error instanceof ApiClientError ? error.message : undefined,
      );
    },
  });

  const shareMutation = useMutation({
    mutationFn: () => api.post<{ shareCount: number }>(`/posts/${post.id}/share`, {}),
    onMutate: () => setLocalShareCount((count) => count + 1),
    onSuccess: (data) => setLocalShareCount(data.shareCount),
    onError: () => setLocalShareCount(post.shareCount),
  });

  const bookmarkMutation = useMutation({
    mutationFn: (nextBookmarked: boolean) =>
      nextBookmarked
        ? api.post("/bookmarks", { targetType: "POST", targetId: post.id })
        : api.del("/bookmarks", { body: { targetType: "POST", targetId: post.id } }),
    onMutate: (nextBookmarked: boolean) => {
      const previous = bookmarked;
      setBookmarked(nextBookmarked);
      return previous;
    },
    onError: (_err, _vars, previous) => {
      if (typeof previous === "boolean") setBookmarked(previous);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: () => api.del(`/posts/${post.id}`),
    onSuccess: () => {
      toast.success(t("postDeleted"));
      void queryClient.invalidateQueries({ queryKey: ["feed"] });
      void queryClient.invalidateQueries({ queryKey: ["posts"] });
    },
    onError: (error) => {
      toast.error(
        tRoot("errors.generic"),
        error instanceof ApiClientError ? error.message : undefined,
      );
    },
  });

  const isOwner = user?.id === post.author.id;
  const canDelete = isOwner || user?.roleKey === "ADMIN";
  const authorHref = `/authors/${post.author.username}`;
  const permalink = `/posts/${post.id}`;
  const contentHref = post.article
    ? `/articles/${post.article.slug}`
    : post.book
      ? `/books/${post.book.slug}`
      : null;
  const contentTitle = post.article?.title ?? post.book?.title;

  const toggleComments = () => {
    if (onCommentsClick) {
      onCommentsClick();
      return;
    }
    setShowComments((value) => !value);
  };

  const handleLike = () => {
    if (!user) {
      router.push(`/login?next=${encodeURIComponent(pathname)}`);
      return;
    }
    likeMutation.mutate(!localLiked);
  };

  const handleBookmark = () => {
    if (!user) {
      router.push(`/login?next=${encodeURIComponent(pathname)}`);
      return;
    }
    bookmarkMutation.mutate(!bookmarked);
  };

  const openImage = (index: number) => mediaViewer.openAt(index);

  /**
   * Smart grid layout based on image count:
   * 1 image  -> full width
   * 2 images -> side by side
   * 3 images -> 1 large + 2 small
   * 4+ images -> 2x2 grid with "+N" overlay
   */
  const renderImageGrid = () => {
    if (images.length === 0) return null;

    const displayImages = images.slice(0, 4);
    const hasMore = images.length > 4;

    if (images.length === 1) {
      return (
        <button
          type="button"
          onClick={() => openImage(0)}
          className="block w-full overflow-hidden rounded-xl border"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={images[0]}
            alt={imageAlt(0)}
            loading="lazy"
            className="max-h-[600px] w-full object-cover transition-opacity hover:opacity-90"
          />
        </button>
      );
    }

    return (
      <div
        className={cn(
          "grid overflow-hidden rounded-xl border",
          images.length === 2 ? "grid-cols-2 gap-0.5" : "grid-cols-2 grid-rows-2 gap-0.5",
        )}
      >
        {displayImages.map((src, index) => {
          const isLarge = images.length === 3 && index === 0;
          const showOverlay = index === 3 && hasMore;

          return (
            <button
              key={`${src}-${index}`}
              type="button"
              onClick={() => openImage(index)}
              className={cn("relative block overflow-hidden", isLarge && "row-span-2")}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={src}
                alt={imageAlt(index)}
                loading="lazy"
                className={cn(
                  "w-full object-cover transition-opacity hover:opacity-90",
                  isLarge ? "h-full min-h-[300px]" : "h-40 sm:h-48",
                )}
              />
              {showOverlay && (
                <div className="absolute inset-0 flex items-center justify-center bg-black/50">
                  <span className="text-3xl font-bold text-white">+{images.length - 4}</span>
                </div>
              )}
            </button>
          );
        })}
      </div>
    );
  };

  return (
    <>
      <article className="ink-card space-y-3 p-5">
        {/* Header */}
        <header className="flex items-start justify-between gap-3">
          <Link href={authorHref} className="flex min-w-0 items-center gap-3">
            <Avatar src={post.author.avatarUrl} name={authorName} size="md" />
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold">{authorName}</p>
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <span>@{post.author.username}</span>
                <span>·</span>
                <span>{formatRelativeTime(post.publishedAt, locale)}</span>
              </div>
            </div>
          </Link>
          <div className="flex items-center gap-1">
            {post.visibility !== "PUBLIC" && (
              <Badge variant="secondary" className="text-[10px]">
                {post.visibility === "FOLLOWERS" ? t("followersOnly") : t("private")}
              </Badge>
            )}
            {canDelete && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8"
                    aria-label={tCommon("actions")}
                  >
                    <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem
                    className="text-destructive"
                    onClick={() => setDeleteOpen(true)}
                  >
                    <Trash2 className="me-2 h-4 w-4" aria-hidden="true" />
                    {t("deletePost")}
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            )}
          </div>
        </header>

        {/* Body */}
        {post.body && <p className="whitespace-pre-wrap text-sm leading-7">{post.body}</p>}

        {/* Videos — CHANGE (seo): named for assistive tech and crawlers. */}
        {videos.length > 0 && (
          <div className="space-y-2">
            {videos.map((src) => (
              <video
                key={src}
                src={src}
                controls
                preload="metadata"
                aria-label={videoLabel}
                className="w-full rounded-xl border"
                style={{ maxHeight: "500px" }}
              >
                <track kind="captions" />
              </video>
            ))}
          </div>
        )}

        {/* Image grid */}
        {renderImageGrid()}

        {/* Attached content (article/book) */}
        {contentHref && contentTitle && (
          <Link
            href={contentHref}
            className="block rounded-lg border bg-muted/40 p-3 text-sm transition-colors hover:border-[hsl(var(--ink)/0.45)]"
          >
            <p className="text-xs uppercase tracking-wider text-muted-foreground">
              {post.article ? tRoot("nav.articles") : tRoot("nav.books")}
            </p>
            <p className="mt-1 font-medium">{contentTitle}</p>
          </Link>
        )}

        {/* Action bar */}
        <div className="flex items-center gap-1 border-t pt-3">
          <button
            type="button"
            onClick={handleLike}
            disabled={likeMutation.isPending}
            aria-pressed={localLiked}
            className={cn(
              "inline-flex flex-1 items-center justify-center gap-2 rounded-lg py-2 text-sm transition-colors",
              localLiked
                ? "text-destructive"
                : "text-muted-foreground hover:bg-accent hover:text-foreground",
            )}
          >
            <Heart className={cn("h-4 w-4", localLiked && "fill-current")} aria-hidden="true" />
            <span className="tabular-nums">{localLikeCount}</span>
          </button>

          <button
            type="button"
            onClick={toggleComments}
            aria-expanded={showComments}
            className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg py-2 text-sm text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          >
            <MessageSquare className="h-4 w-4" aria-hidden="true" />
            <span className="tabular-nums">{post.commentCount}</span>
          </button>

          <button
            type="button"
            onClick={handleBookmark}
            disabled={bookmarkMutation.isPending}
            aria-pressed={bookmarked}
            className={cn(
              "inline-flex flex-1 items-center justify-center gap-2 rounded-lg py-2 text-sm transition-colors",
              bookmarked
                ? "text-[hsl(var(--amber))]"
                : "text-muted-foreground hover:bg-accent hover:text-foreground",
            )}
          >
            <Bookmark className={cn("h-4 w-4", bookmarked && "fill-current")} aria-hidden="true" />
          </button>

          <div className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg py-2 text-sm text-muted-foreground">
            <ShareMenu
              title={post.body.slice(0, 80) || post.author.username}
              path={permalink}
              size="icon"
              variant="ghost"
              iconOnly
              className="h-8 w-8"
              onShared={() => shareMutation.mutate()}
            />
            <span className="tabular-nums">{localShareCount}</span>
          </div>
        </div>

        {/* Comments section */}
        {showComments && (
          <div className="border-t pt-4">
            <CommentList
              targetType="POST"
              targetId={post.id}
              targetLabel={post.body.slice(0, 80)}
            />
          </div>
        )}
      </article>

      {/* Full-screen image viewer */}
      <MediaViewer
        images={images}
        initialIndex={mediaViewer.index ?? 0}
        open={mediaViewer.open}
        onClose={mediaViewer.close}
      />

      <ConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title={t("deletePost")}
        description={tRoot("common.confirm")}
        confirmLabel={tCommon("delete")}
        destructive
        onConfirm={() => deleteMutation.mutate()}
      />
    </>
  );
}
