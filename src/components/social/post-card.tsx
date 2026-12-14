"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useLocale, useTranslations } from "next-intl";
import { Heart, MessageSquare, MoreHorizontal, Trash2 } from "lucide-react";
import { Link, usePathname, useRouter } from "@/i18n/navigation";
import { api, ApiClientError } from "@/lib/api-client";
import {
  Avatar,
  Badge,
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { ShareMenu } from "@/components/shared/share-menu";
import { CommentList } from "@/components/social/comment-list";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/use-auth";
import { formatRelativeTime } from "@/lib/format";

export interface PostCardData {
  id: string;
  body: string;
  /** CHANGE (social-home): attached media (image URLs or { url } objects). */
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
  /** Optional external handler; when omitted the card toggles its own thread. */
  onCommentsClick?(): void;
  /** Permalink page opens the thread immediately. */
  defaultCommentsOpen?: boolean;
}

/**
 * CHANGE (social-home): normalise attached media into displayable image URLs.
 * Accepts plain strings or objects exposing a `url` field, and only keeps
 * http(s) or root-relative sources so nothing unsafe reaches the <img> tag.
 */
function mediaUrls(media: unknown[] | undefined, limit = 4): string[] {
  if (!Array.isArray(media)) return [];
  const urls: string[] = [];
  for (const item of media) {
    const raw =
      typeof item === "string"
        ? item
        : item && typeof item === "object" && "url" in item
          ? (item as { url?: unknown }).url
          : null;
    if (typeof raw !== "string") continue;
    const value = raw.trim();
    if (!value) continue;
    if (!/^(https?:\/\/|\/)/i.test(value)) continue;
    urls.push(value);
    if (urls.length >= limit) break;
  }
  return urls;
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

  const images = mediaUrls(post.media);

  const likeMutation = useMutation({
    mutationFn: () =>
      localLiked ? api.del(`/posts/${post.id}/like`) : api.post(`/posts/${post.id}/like`, {}),
    onMutate: () => {
      setLocalLiked((value) => !value);
      setLocalLikeCount((count) => (localLiked ? Math.max(0, count - 1) : count + 1));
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

  /**
   * Sharing is a public, fire-and-forget counter. Failures stay silent so the
   * share sheet is never interrupted by a toast.
   */
  const shareMutation = useMutation({
    mutationFn: () => api.post<{ shareCount: number }>(`/posts/${post.id}/share`, {}),
    onMutate: () => setLocalShareCount((count) => count + 1),
    onSuccess: (data) => setLocalShareCount(data.shareCount),
    onError: () => setLocalShareCount(post.shareCount),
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

  // CHANGE (social-home): guests are routed to login instead of hitting a
  // dead disabled button, and they return to this exact page afterwards.
  const handleLike = () => {
    if (!user) {
      router.push(`/login?next=${encodeURIComponent(pathname)}`);
      return;
    }
    likeMutation.mutate();
  };

  return (
    <>
      <article className="ink-card space-y-3 p-5">
        <header className="flex items-start justify-between gap-3">
          <Link href={authorHref} className="flex min-w-0 items-center gap-3">
            <Avatar
              src={post.author.avatarUrl}
              name={post.author.name ?? post.author.username}
              size="md"
            />
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold">
                {post.author.name ?? post.author.username}
              </p>
              <p className="text-xs text-muted-foreground">@{post.author.username}</p>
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

        {post.body && <p className="whitespace-pre-wrap text-sm leading-7">{post.body}</p>}

        {/* CHANGE (social-home): attached images grid. */}
        {images.length > 0 && (
          <div
            className={
              images.length === 1
                ? "overflow-hidden rounded-lg border"
                : "grid grid-cols-2 gap-1.5 overflow-hidden rounded-lg"
            }
          >
            {images.map((src, index) => (
              <a
                key={`${src}-${index}`}
                href={src}
                target="_blank"
                rel="noopener noreferrer"
                className="block bg-muted/40"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={src}
                  alt=""
                  loading="lazy"
                  className={
                    images.length === 1
                      ? "max-h-[520px] w-full object-cover"
                      : "h-40 w-full object-cover sm:h-52"
                  }
                />
              </a>
            ))}
          </div>
        )}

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

        <Link href={permalink} className="block text-xs text-muted-foreground hover:text-primary">
          {formatRelativeTime(post.publishedAt, locale)}
        </Link>

        <div className="flex items-center gap-4 border-t pt-3 text-sm">
          <button
            type="button"
            onClick={handleLike}
            disabled={likeMutation.isPending}
            aria-pressed={localLiked}
            className="inline-flex items-center gap-1.5 text-muted-foreground transition-colors hover:text-destructive disabled:opacity-50"
          >
            <Heart
              className={`h-4 w-4 ${localLiked ? "fill-destructive text-destructive" : ""}`}
              aria-hidden="true"
            />
            <span className="tabular-nums">{localLikeCount}</span>
          </button>

          <button
            type="button"
            onClick={toggleComments}
            aria-expanded={showComments}
            className="inline-flex items-center gap-1.5 text-muted-foreground transition-colors hover:text-foreground"
          >
            <MessageSquare className="h-4 w-4" aria-hidden="true" />
            <span className="tabular-nums">{post.commentCount}</span>
            <span className="sr-only">
              {showComments ? t("hideComments") : tRoot("comments.comments")}
            </span>
          </button>

          <div className="ms-auto inline-flex items-center gap-1.5 text-muted-foreground">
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
