"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocale, useTranslations } from "next-intl";
import { Check, Heart, MessageSquare, Pencil, Trash2, X } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { api, ApiClientError } from "@/lib/api-client";
import { Avatar, Badge, Button, Textarea } from "@/components/ui";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { ReportButton } from "@/components/shared/report-dialog";
import { useAuth } from "@/hooks/use-auth";
import { useToast } from "@/hooks/use-toast";
import { formatRelativeTime } from "@/lib/format";
import { cn } from "@/lib/utils";

export interface Comment {
  id: string;
  body: string;
  status: string;
  likeCount: number;
  parentId: string | null;
  createdAt: string;
  updatedAt: string;
  author: { id: string; username: string; name: string | null; avatarUrl: string | null };
  replyCount: number;
  viewerLiked: boolean;
}

export interface CommentListProps {
  targetType: "ARTICLE" | "BOOK" | "CHAPTER" | "POST";
  targetId: string;
  targetLabel?: string;
}

export function CommentList({ targetType, targetId, targetLabel }: CommentListProps) {
  const t = useTranslations("comments");
  const tCommon = useTranslations("common");
  const tErrors = useTranslations("errors");
  const locale = useLocale();
  const toast = useToast();
  const queryClient = useQueryClient();
  const { user } = useAuth();

  const [draft, setDraft] = useState("");
  const [replyTo, setReplyTo] = useState<Comment | null>(null);
  const [editing, setEditing] = useState<Comment | null>(null);
  const [editBody, setEditBody] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<Comment | null>(null);
  const [openReplies, setOpenReplies] = useState<Record<string, boolean>>({});

  const key = ["comments", targetType, targetId];

  const { data, isLoading } = useQuery({
    queryKey: key,
    queryFn: () =>
      api.getPage<Comment>("/comments", { query: { targetType, targetId, pageSize: 50 } }),
  });

  const invalidate = () => queryClient.invalidateQueries({ queryKey: key });
  const onError = (error: unknown) =>
    toast.error(tErrors("generic"), error instanceof ApiClientError ? error.message : undefined);

  const submit = useMutation({
    mutationFn: () =>
      api.post("/comments", {
        targetType,
        targetId,
        body: draft.trim(),
        parentId: replyTo?.id ?? null,
      }),
    onSuccess: () => {
      toast.success(t("posted"));
      setDraft("");
      if (replyTo) setOpenReplies((prev) => ({ ...prev, [replyTo.id]: true }));
      setReplyTo(null);
      void invalidate();
    },
    onError,
  });

  const saveEdit = useMutation({
    mutationFn: () => api.patch(`/comments/${editing!.id}`, { body: editBody.trim() }),
    onSuccess: () => {
      toast.success(t("updated"));
      setEditing(null);
      void invalidate();
    },
    onError,
  });

  const remove = useMutation({
    mutationFn: (id: string) => api.del(`/comments/${id}`),
    onSuccess: () => {
      toast.success(t("deleted"));
      setDeleteTarget(null);
      void invalidate();
    },
    onError,
  });

  // SAFE MAPPING: Ensures 'comments' is always an array, preventing the .map crash
  const comments = data?.items ?? [];

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <h3 className="flex items-center gap-2 text-lg font-semibold tracking-tight">
          <MessageSquare className="ink-text h-4 w-4" aria-hidden="true" />
          {t("comments")}
          {data?.meta?.total ? (
            <Badge variant="secondary" className="tabular-nums">
              {data.meta.total}
            </Badge>
          ) : null}
        </h3>
        {targetLabel && (
          <ReportButton targetType={targetType} targetId={targetId} targetLabel={targetLabel} />
        )}
      </div>

      {user ? (
        <div className="ink-card space-y-3 p-4">
          {replyTo && (
            <div className="flex items-center justify-between gap-2 rounded-md bg-muted/50 px-3 py-1.5 text-xs">
              <span className="truncate">
                {t("replyingTo", { name: replyTo.author.name ?? replyTo.author.username })}
              </span>
              <button
                type="button"
                onClick={() => setReplyTo(null)}
                className="shrink-0 text-primary hover:underline"
              >
                {tCommon("cancel")}
              </button>
            </div>
          )}
          <Textarea
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            placeholder={t("commentPlaceholder")}
            rows={3}
            maxLength={2000}
            aria-label={t("commentPlaceholder")}
          />
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] tabular-nums text-muted-foreground">
              {draft.length}/2000
            </span>
            <Button
              size="sm"
              onClick={() => submit.mutate()}
              loading={submit.isPending}
              disabled={!draft.trim()}
            >
              {replyTo ? t("reply") : t("submit")}
            </Button>
          </div>
        </div>
      ) : (
        <div className="rounded-lg border bg-muted/30 p-4 text-center text-sm text-muted-foreground">
          <Link href="/login" className="font-medium text-primary hover:underline">
            {t("loginToComment")}
          </Link>
        </div>
      )}

      {isLoading ? (
        <p className="py-8 text-center text-sm text-muted-foreground">{tCommon("loading")}</p>
      ) : comments.length === 0 ? (
        <p className="py-8 text-center text-sm text-muted-foreground">{t("noComments")}</p>
      ) : (
        <ul className="space-y-3">
          {comments.map((comment) => (
            <CommentThread
              key={comment.id}
              comment={comment}
              targetType={targetType}
              targetId={targetId}
              locale={locale}
              currentUserId={user?.id ?? null}
              repliesOpen={Boolean(openReplies[comment.id])}
              onToggleReplies={() =>
                setOpenReplies((prev) => ({ ...prev, [comment.id]: !prev[comment.id] }))
              }
              onReply={() => {
                setReplyTo(comment);
                setDraft("");
              }}
              onEdit={() => {
                setEditing(comment);
                setEditBody(comment.body);
              }}
              onDelete={() => setDeleteTarget(comment)}
              editing={editing?.id === comment.id}
              editBody={editBody}
              onEditBodyChange={setEditBody}
              onSaveEdit={() => saveEdit.mutate()}
              onCancelEdit={() => setEditing(null)}
              savingEdit={saveEdit.isPending}
            />
          ))}
        </ul>
      )}

      <ConfirmDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
        title={t("delete")}
        description={deleteTarget?.body}
        confirmLabel={tCommon("delete")}
        destructive
        onConfirm={async () => {
          if (deleteTarget) await remove.mutateAsync(deleteTarget.id);
        }}
      />
    </div>
  );
}

interface ThreadProps {
  comment: Comment;
  targetType: "ARTICLE" | "BOOK" | "CHAPTER" | "POST";
  targetId: string;
  locale: string;
  currentUserId: string | null;
  repliesOpen: boolean;
  onToggleReplies(): void;
  onReply(): void;
  onEdit(): void;
  onDelete(): void;
  editing: boolean;
  editBody: string;
  onEditBodyChange(value: string): void;
  onSaveEdit(): void;
  onCancelEdit(): void;
  savingEdit: boolean;
}

function CommentThread(props: ThreadProps) {
  const { comment, targetType, targetId, locale, currentUserId, repliesOpen, onToggleReplies } =
    props;
  const t = useTranslations("comments");
  const queryClient = useQueryClient();

  const replies = useQuery({
    queryKey: ["comments", targetType, targetId, comment.id],
    queryFn: () =>
      api.getPage<Comment>("/comments", {
        query: { targetType, targetId, parentId: comment.id, pageSize: 50 },
      }),
    enabled: repliesOpen,
  });

  //   const isOwner = currentUserId === comment.author.id;

  return (
    <li className="space-y-2">
      <CommentBody {...props} />

      {comment.replyCount > 0 && (
        <button
          type="button"
          onClick={onToggleReplies}
          className="ms-11 text-xs font-medium text-primary hover:underline"
        >
          {repliesOpen ? t("hideReplies") : t("showReplies", { count: comment.replyCount })}
        </button>
      )}

      {repliesOpen && (
        <ul className="ms-11 space-y-2 border-s-2 border-border ps-3">
          {replies.isLoading ? (
            <li className="text-xs text-muted-foreground">…</li>
          ) : (
            // SAFE MAPPING: Ensures replies.data?.items is always an array
            (replies.data?.items ?? []).map((reply) => (
              <li key={reply.id} className="flex gap-2">
                <Avatar
                  src={reply.author.avatarUrl}
                  name={reply.author.name ?? reply.author.username}
                  size="sm"
                  className="h-7 w-7"
                />
                <div className="min-w-0 flex-1 rounded-lg bg-muted/40 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <Link
                      href={`/authors/${reply.author.username}`}
                      className="truncate text-xs font-semibold hover:underline"
                    >
                      {reply.author.name ?? reply.author.username}
                    </Link>
                    <span className="shrink-0 text-[10px] text-muted-foreground">
                      {formatRelativeTime(reply.createdAt, locale)}
                    </span>
                  </div>
                  <p className="mt-1 whitespace-pre-wrap text-sm leading-6">{reply.body}</p>
                  {currentUserId === reply.author.id && (
                    <button
                      type="button"
                      onClick={async () => {
                        await api.del(`/comments/${reply.id}`);
                        void queryClient.invalidateQueries({
                          queryKey: ["comments", targetType, targetId],
                        });
                      }}
                      className="mt-1 text-[11px] text-muted-foreground hover:text-destructive"
                    >
                      {t("delete")}
                    </button>
                  )}
                </div>
              </li>
            ))
          )}
        </ul>
      )}
    </li>
  );
}

function CommentBody({
  comment,
  locale,
  currentUserId,
  onReply,
  onEdit,
  onDelete,
  editing,
  editBody,
  onEditBodyChange,
  onSaveEdit,
  onCancelEdit,
  savingEdit,
}: ThreadProps) {
  const t = useTranslations("comments");
  const tCommon = useTranslations("common");
  const queryClient = useQueryClient();
  const [liked, setLiked] = useState(comment.viewerLiked);
  const [likeCount, setLikeCount] = useState(comment.likeCount);

  const like = useMutation({
    mutationFn: (nextLiked: boolean) =>
      nextLiked
        ? api.post<{ liked: boolean }>("/likes", { targetType: "COMMENT", targetId: comment.id })
        : api.del<{ liked: boolean }>("/likes", {
            body: { targetType: "COMMENT", targetId: comment.id },
          }),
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
    },
    onSettled: () => void queryClient.invalidateQueries({ queryKey: ["comments"] }),
  });

  const isOwner = currentUserId === comment.author.id;

  return (
    <div className="flex gap-3">
      <Link href={`/authors/${comment.author.username}`} className="shrink-0">
        <Avatar
          src={comment.author.avatarUrl}
          name={comment.author.name ?? comment.author.username}
          size="sm"
        />
      </Link>

      <div className="min-w-0 flex-1">
        <div className="ink-card p-3">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <Link
                href={`/authors/${comment.author.username}`}
                className="block truncate text-sm font-medium hover:underline"
              >
                {comment.author.name ?? comment.author.username}
              </Link>
              <p className="text-[11px] text-muted-foreground">
                {formatRelativeTime(comment.createdAt, locale)}
                {comment.updatedAt !== comment.createdAt ? ` · ${t("edited")}` : ""}
              </p>
            </div>
            {isOwner && !editing && (
              <span className="flex shrink-0 gap-0.5">
                <button
                  type="button"
                  onClick={onEdit}
                  className="rounded p-1 text-muted-foreground hover:bg-accent hover:text-foreground"
                  aria-label={tCommon("edit")}
                >
                  <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={onDelete}
                  className="rounded p-1 text-muted-foreground hover:bg-accent hover:text-destructive"
                  aria-label={t("delete")}
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </span>
            )}
          </div>

          {editing ? (
            <div className="mt-2 space-y-2">
              <Textarea
                value={editBody}
                onChange={(event) => onEditBodyChange(event.target.value)}
                rows={3}
                maxLength={2000}
              />
              <div className="flex justify-end gap-1.5">
                <Button size="sm" variant="ghost" onClick={onCancelEdit} disabled={savingEdit}>
                  <X className="me-1 h-3.5 w-3.5" aria-hidden="true" />
                  {tCommon("cancel")}
                </Button>
                <Button
                  size="sm"
                  onClick={onSaveEdit}
                  loading={savingEdit}
                  disabled={!editBody.trim()}
                >
                  <Check className="me-1 h-3.5 w-3.5" aria-hidden="true" />
                  {tCommon("save")}
                </Button>
              </div>
            </div>
          ) : (
            <p className="mt-2 whitespace-pre-wrap text-sm leading-7">{comment.body}</p>
          )}
        </div>

        {!editing && (
          <div className="mt-1 flex items-center gap-1">
            <button
              type="button"
              onClick={() => currentUserId && like.mutate(!liked)}
              disabled={!currentUserId || like.isPending}
              className={cn(
                "inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium transition-colors disabled:opacity-50",
                liked
                  ? "text-[hsl(var(--vermillion))]"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              <Heart className={cn("h-3.5 w-3.5", liked && "fill-current")} aria-hidden="true" />
              <span className="tabular-nums">{likeCount}</span>
            </button>
            {currentUserId && (
              <button
                type="button"
                onClick={onReply}
                className="rounded px-2 py-1 text-[11px] font-medium text-muted-foreground hover:text-foreground"
              >
                {t("reply")}
              </button>
            )}
            <ReportButton
              targetType="COMMENT"
              targetId={comment.id}
              targetLabel={comment.body.slice(0, 80)}
              className="px-2 py-1 text-[11px]"
            />
          </div>
        )}
      </div>
    </div>
  );
}
