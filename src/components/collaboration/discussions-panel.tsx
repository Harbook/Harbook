"use client";

import { useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import {
  AlertTriangle,
  CheckCircle2,
  Heart,
  MessageSquare,
  PencilLine,
  Plus,
  RotateCcw,
  Trash2,
} from "lucide-react";
import { ApiClientError } from "@/lib/api-client";
import { useToast } from "@/hooks/use-toast";
import { formatRelativeTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import { EmptyState } from "@/components/shared/empty-state";
import { LoadingState } from "@/components/shared/loading-state";
import { ErrorState } from "@/components/shared/error-state";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Avatar } from "@/components/ui/avatar";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useAuth } from "@/hooks/use-auth";
import {
  useCreateThread,
  useDeleteDiscussionComment,
  useDiscussionChannels,
  useDiscussionThread,
  useDiscussionThreads,
  useEditDiscussionComment,
  useReplyToThread,
  useResolveThread,
  useToggleReaction,
  type DiscussionComment,
} from "@/hooks/use-collaboration-discussions";
import { CommentBody } from "./comment-body";
import { MentionTextarea } from "./mention-textarea";

export interface DiscussionsPanelProps {
  workspaceId: string;
  /** Chapter mode locks the scope to one chapter (editorial comments). */
  chapterId?: string;
  initialThreadId?: string | null;
}

export function DiscussionsPanel({
  workspaceId,
  chapterId,
  initialThreadId,
}: DiscussionsPanelProps) {
  const t = useTranslations("collaboration");
  const tCommon = useTranslations("common");
  const tRoot = useTranslations();
  const locale = useLocale();
  const toast = useToast();
  const { user } = useAuth();

  const channels = useDiscussionChannels(workspaceId, !chapterId);
  const [channelId, setChannelId] = useState<string | null>(null);
  const [state, setState] = useState<"open" | "resolved" | "all">("open");
  const [openThreadId, setOpenThreadId] = useState<string | null>(initialThreadId ?? null);
  const [composeOpen, setComposeOpen] = useState(false);
  const [draft, setDraft] = useState("");

  useEffect(() => {
    if (chapterId) return;
    if (channelId) return;
    const first = channels.data?.channels[0];
    if (first) setChannelId(first.id);
  }, [channels.data, channelId, chapterId]);

  useEffect(() => {
    if (initialThreadId) setOpenThreadId(initialThreadId);
  }, [initialThreadId]);

  const scope = chapterId ? { chapterId } : { channelId: channelId ?? undefined };
  const threads = useDiscussionThreads(workspaceId, scope, state);
  const create = useCreateThread(workspaceId);

  const onError = (error: unknown) =>
    toast.error(
      tRoot("errors.generic"),
      error instanceof ApiClientError ? error.message : undefined,
    );

  const activeChannel = channels.data?.channels.find((channel) => channel.id === channelId);
  const canPost = chapterId ? true : (activeChannel?.canPost ?? false);

  const submit = async () => {
    try {
      const result = await create.mutateAsync({ ...scope, body: draft.trim() });
      setDraft("");
      setComposeOpen(false);
      setOpenThreadId(result.threadId);
      toast.success(t("discussions.created"));
    } catch (error) {
      onError(error);
    }
  };

  if (!chapterId && channels.isLoading) return <LoadingState />;
  if (!chapterId && channels.isError) return <ErrorState onRetry={() => void channels.refetch()} />;

  return (
    <div className="space-y-4">
      {!chapterId && (
        <div className="no-scrollbar flex gap-1 overflow-x-auto border-b">
          {(channels.data?.channels ?? []).map((channel) => (
            <button
              key={channel.id}
              type="button"
              onClick={() => setChannelId(channel.id)}
              className={cn(
                "-mb-px shrink-0 border-b-2 px-3 py-2 text-sm font-medium transition-colors",
                channelId === channel.id
                  ? "border-primary text-primary"
                  : "border-transparent text-muted-foreground hover:text-foreground",
              )}
            >
              {t(`discussions.channels.${channel.key}`, { defaultMessage: channel.name })}
              <span className="ms-1.5 rounded-full bg-muted px-1.5 text-[11px] tabular-nums">
                {channel.threadCount}
              </span>
            </button>
          ))}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-1">
          {(["open", "resolved", "all"] as const).map((value) => (
            <Button
              key={value}
              size="sm"
              variant={state === value ? "default" : "outline"}
              onClick={() => setState(value)}
            >
              {t(`discussions.state.${value}`)}
            </Button>
          ))}
        </div>
        {canPost && (
          <Button size="sm" onClick={() => setComposeOpen(true)}>
            <Plus className="me-1.5 h-3.5 w-3.5" aria-hidden="true" />
            {t("discussions.new")}
          </Button>
        )}
      </div>

      {threads.isLoading ? (
        <LoadingState />
      ) : threads.isError ? (
        <ErrorState onRetry={() => void threads.refetch()} />
      ) : (threads.data?.items.length ?? 0) === 0 ? (
        <EmptyState
          icon={MessageSquare}
          title={t("discussions.empty")}
          description={t("discussions.emptyDesc")}
        />
      ) : (
        <ul className="space-y-2">
          {(threads.data?.items ?? []).map((thread) => (
            <li key={thread.id}>
              <Card className="ink-card-hover">
                <CardContent className="space-y-2 p-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <Avatar
                      src={thread.comment.author.avatarUrl}
                      name={thread.comment.author.name ?? thread.comment.author.username}
                      size="xs"
                    />
                    <span className="text-xs font-medium">
                      {thread.comment.author.name ?? thread.comment.author.username}
                    </span>
                    <span className="text-[11px] text-muted-foreground">
                      {formatRelativeTime(thread.createdAt, locale)}
                    </span>
                    {thread.resolvedAt && (
                      <Badge variant="success" className="gap-1 text-[10px]">
                        <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                        {t("discussions.resolved")}
                      </Badge>
                    )}
                    {thread.outdated && (
                      <Badge variant="warning" className="gap-1 text-[10px]">
                        <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                        {t("discussions.outdated")}
                      </Badge>
                    )}
                    {thread.chapterTitle && (
                      <Badge variant="outline" className="text-[10px]">
                        {thread.chapterTitle}
                      </Badge>
                    )}
                  </div>
                  <CommentBody body={thread.comment.body} />
                  <Button size="sm" variant="ghost" onClick={() => setOpenThreadId(thread.id)}>
                    <MessageSquare className="me-1.5 h-3.5 w-3.5" aria-hidden="true" />
                    {t("discussions.replies", { count: thread.comment.replyCount })}
                  </Button>
                </CardContent>
              </Card>
            </li>
          ))}
        </ul>
      )}

      <Dialog open={composeOpen} onOpenChange={setComposeOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{t("discussions.new")}</DialogTitle>
          </DialogHeader>
          <MentionTextarea
            workspaceId={workspaceId}
            value={draft}
            onChange={setDraft}
            rows={5}
            autoFocus
          />
          <DialogFooter>
            <Button variant="outline" onClick={() => setComposeOpen(false)}>
              {tCommon("cancel")}
            </Button>
            <Button
              onClick={() => void submit()}
              loading={create.isPending}
              disabled={!draft.trim()}
            >
              {tCommon("create")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ThreadDialog
        workspaceId={workspaceId}
        threadId={openThreadId}
        viewerId={user?.id ?? null}
        onClose={() => setOpenThreadId(null)}
      />
    </div>
  );
}

function ThreadDialog({
  workspaceId,
  threadId,
  viewerId,
  onClose,
}: {
  workspaceId: string;
  threadId: string | null;
  viewerId: string | null;
  onClose(): void;
}) {
  const t = useTranslations("collaboration");
  const tCommon = useTranslations("common");
  const tRoot = useTranslations();
  const locale = useLocale();
  const toast = useToast();

  const thread = useDiscussionThread(workspaceId, threadId);
  const reply = useReplyToThread(workspaceId, threadId ?? "");
  const resolve = useResolveThread(workspaceId, threadId ?? "");
  const react = useToggleReaction(workspaceId, threadId ?? "");
  const edit = useEditDiscussionComment(workspaceId, threadId ?? "");
  const remove = useDeleteDiscussionComment(workspaceId, threadId ?? "");

  const [body, setBody] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editBody, setEditBody] = useState("");

  const onError = (error: unknown) =>
    toast.error(
      tRoot("errors.generic"),
      error instanceof ApiClientError ? error.message : undefined,
    );

  const send = async () => {
    try {
      await reply.mutateAsync(body.trim());
      setBody("");
    } catch (error) {
      onError(error);
    }
  };

  const saveEdit = async () => {
    if (!editingId) return;
    try {
      await edit.mutateAsync({ commentId: editingId, body: editBody.trim() });
      setEditingId(null);
    } catch (error) {
      onError(error);
    }
  };

  const data = thread.data;

  const renderComment = (comment: DiscussionComment, isRoot: boolean) => (
    <div
      key={comment.id}
      className={cn("space-y-2 rounded-lg border p-3", !isRoot && "ms-6 bg-muted/20")}
    >
      <div className="flex flex-wrap items-center gap-2">
        <Avatar
          src={comment.author.avatarUrl}
          name={comment.author.name ?? comment.author.username}
          size="xs"
        />
        <span className="text-xs font-medium">
          {comment.author.name ?? comment.author.username}
        </span>
        <span className="text-[11px] text-muted-foreground">
          {formatRelativeTime(comment.createdAt, locale)}
        </span>
      </div>

      {editingId === comment.id ? (
        <div className="space-y-2">
          <MentionTextarea
            workspaceId={workspaceId}
            value={editBody}
            onChange={setEditBody}
            rows={3}
          />
          <div className="flex gap-2">
            <Button size="sm" onClick={() => void saveEdit()} loading={edit.isPending}>
              {tCommon("save")}
            </Button>
            <Button size="sm" variant="outline" onClick={() => setEditingId(null)}>
              {tCommon("cancel")}
            </Button>
          </div>
        </div>
      ) : (
        <CommentBody body={comment.body} />
      )}

      <div className="flex flex-wrap items-center gap-1">
        <Button
          size="sm"
          variant="ghost"
          className={cn("h-7 gap-1", comment.viewerLiked && "text-primary")}
          onClick={() => react.mutate(comment.id, { onError })}
        >
          <Heart
            className={cn("h-3.5 w-3.5", comment.viewerLiked && "fill-current")}
            aria-hidden="true"
          />
          <span className="tabular-nums">{comment.likeCount}</span>
        </Button>
        {viewerId === comment.author.id && (
          <Button
            size="sm"
            variant="ghost"
            className="h-7"
            onClick={() => {
              setEditingId(comment.id);
              setEditBody(comment.body);
            }}
          >
            <PencilLine className="me-1 h-3.5 w-3.5" aria-hidden="true" />
            {tCommon("edit")}
          </Button>
        )}
        {(viewerId === comment.author.id || data?.canModerate) && (
          <Button
            size="sm"
            variant="ghost"
            className="h-7 text-destructive"
            onClick={() => remove.mutate(comment.id, { onError })}
          >
            <Trash2 className="me-1 h-3.5 w-3.5" aria-hidden="true" />
            {tCommon("delete")}
          </Button>
        )}
      </div>
    </div>
  );

  return (
    <Dialog open={threadId !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex flex-wrap items-center gap-2">
            {t("discussions.thread")}
            {data?.chapterTitle && <Badge variant="outline">{data.chapterTitle}</Badge>}
            {data?.resolvedAt && <Badge variant="success">{t("discussions.resolved")}</Badge>}
            {data?.outdated && <Badge variant="warning">{t("discussions.outdated")}</Badge>}
          </DialogTitle>
        </DialogHeader>

        {thread.isLoading ? (
          <LoadingState />
        ) : thread.isError || !data ? (
          <ErrorState onRetry={() => void thread.refetch()} />
        ) : (
          <div className="space-y-3">
            {renderComment(data.comment, true)}
            {data.replies.map((comment) => renderComment(comment, false))}

            <MentionTextarea
              workspaceId={workspaceId}
              value={body}
              onChange={setBody}
              rows={3}
              label={t("discussions.reply")}
            />

            <DialogFooter>
              {data.canResolve && (
                <Button
                  variant="outline"
                  onClick={() => resolve.mutate(!data.resolvedAt, { onError })}
                  loading={resolve.isPending}
                >
                  {data.resolvedAt ? (
                    <>
                      <RotateCcw className="me-1.5 h-3.5 w-3.5" aria-hidden="true" />
                      {t("discussions.reopen")}
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="me-1.5 h-3.5 w-3.5" aria-hidden="true" />
                      {t("discussions.resolve")}
                    </>
                  )}
                </Button>
              )}
              <Button onClick={() => void send()} loading={reply.isPending} disabled={!body.trim()}>
                {t("discussions.send")}
              </Button>
            </DialogFooter>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
