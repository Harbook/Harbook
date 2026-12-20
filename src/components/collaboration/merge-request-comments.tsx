"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { CheckCircle2, Heart, MessageSquare, PencilLine, RotateCcw, Trash2, X } from "lucide-react";
import { ApiClientError } from "@/lib/api-client";
import { useToast } from "@/hooks/use-toast";
import { formatRelativeTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import { EmptyState } from "@/components/shared/empty-state";
import { LoadingState } from "@/components/shared/loading-state";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Avatar } from "@/components/ui/avatar";
import { useAuth } from "@/hooks/use-auth";
import {
  useCreateMrComment,
  useDeleteMrComment,
  useEditMrComment,
  useResolveMrComment,
  useToggleMrCommentReaction,
  type MrComment,
  type MrCommentThread,
} from "@/hooks/use-collaboration-merge-comments";
import { CommentBody } from "./comment-body";
import { MentionTextarea } from "./mention-textarea";

export interface MergeRequestCommentsProps {
  workspaceId: string;
  mrId: string;
  threads: MrCommentThread[];
  isLoading: boolean;
  canParticipate: boolean;
  canModerate: boolean;
  /** Set when the reviewer clicks "comment" on a diff block. */
  activeBlockKey: string | null;
  onClearBlock(): void;
}

export function MergeRequestComments({
  workspaceId,
  mrId,
  threads,
  isLoading,
  canParticipate,
  canModerate,
  activeBlockKey,
  onClearBlock,
}: MergeRequestCommentsProps) {
  const t = useTranslations("collaboration");
  const tCommon = useTranslations("common");
  const tRoot = useTranslations();
  const locale = useLocale();
  const toast = useToast();
  const { user } = useAuth();

  const create = useCreateMrComment(workspaceId, mrId);
  const edit = useEditMrComment(workspaceId, mrId);
  const remove = useDeleteMrComment(workspaceId, mrId);
  const resolve = useResolveMrComment(workspaceId, mrId);
  const react = useToggleMrCommentReaction(workspaceId, mrId);

  const [body, setBody] = useState("");
  const [replyTo, setReplyTo] = useState<string | null>(null);
  const [replyBody, setReplyBody] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editBody, setEditBody] = useState("");

  const onError = (error: unknown) =>
    toast.error(
      tRoot("errors.generic"),
      error instanceof ApiClientError ? error.message : undefined,
    );

  const submit = async () => {
    try {
      await create.mutateAsync({
        body: body.trim(),
        ...(activeBlockKey ? { blockKey: activeBlockKey } : {}),
      });
      setBody("");
      onClearBlock();
      toast.success(t("mrComments.added"));
    } catch (error) {
      onError(error);
    }
  };

  const sendReply = async (parentId: string) => {
    try {
      await create.mutateAsync({ body: replyBody.trim(), parentId });
      setReplyBody("");
      setReplyTo(null);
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

  const renderComment = (comment: MrComment, isRoot: boolean) => (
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
        {isRoot && comment.resolvedAt && (
          <Badge variant="success" className="gap-1 text-[10px]">
            <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
            {t("mrComments.resolved")}
          </Badge>
        )}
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
          disabled={!canParticipate}
        >
          <Heart
            className={cn("h-3.5 w-3.5", comment.viewerLiked && "fill-current")}
            aria-hidden="true"
          />
          <span className="tabular-nums">{comment.likeCount}</span>
        </Button>
        {isRoot && canParticipate && (
          <Button
            size="sm"
            variant="ghost"
            className="h-7"
            onClick={() => {
              setReplyTo(comment.id);
              setReplyBody("");
            }}
          >
            <MessageSquare className="me-1 h-3.5 w-3.5" aria-hidden="true" />
            {t("mrComments.reply")}
          </Button>
        )}
        {user?.id === comment.author.id && (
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
        {(user?.id === comment.author.id || canModerate) && (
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
        {isRoot && (canModerate || user?.id === comment.author.id) && (
          <Button
            size="sm"
            variant="ghost"
            className="h-7"
            onClick={() =>
              resolve.mutate({ commentId: comment.id, resolved: !comment.resolvedAt }, { onError })
            }
            loading={resolve.isPending}
          >
            {comment.resolvedAt ? (
              <>
                <RotateCcw className="me-1 h-3.5 w-3.5" aria-hidden="true" />
                {t("mrComments.reopen")}
              </>
            ) : (
              <>
                <CheckCircle2 className="me-1 h-3.5 w-3.5" aria-hidden="true" />
                {t("mrComments.resolve")}
              </>
            )}
          </Button>
        )}
      </div>

      {isRoot && replyTo === comment.id && (
        <div className="space-y-2 border-t pt-2">
          <MentionTextarea
            workspaceId={workspaceId}
            value={replyBody}
            onChange={setReplyBody}
            rows={2}
            autoFocus
          />
          <div className="flex gap-2">
            <Button
              size="sm"
              onClick={() => void sendReply(comment.id)}
              loading={create.isPending}
              disabled={!replyBody.trim()}
            >
              {t("mrComments.send")}
            </Button>
            <Button size="sm" variant="outline" onClick={() => setReplyTo(null)}>
              {tCommon("cancel")}
            </Button>
          </div>
        </div>
      )}
    </div>
  );

  return (
    <Card>
      <CardContent className="space-y-4 p-5">
        <h2 className="flex items-center gap-2 text-sm font-semibold">
          <MessageSquare className="teal-text h-4 w-4" aria-hidden="true" />
          {t("mrComments.title")}
          <span className="text-xs tabular-nums text-muted-foreground">({threads.length})</span>
        </h2>

        {isLoading ? (
          <LoadingState />
        ) : threads.length === 0 ? (
          <EmptyState
            icon={MessageSquare}
            title={t("mrComments.empty")}
            description={t("mrComments.emptyDesc")}
          />
        ) : (
          <div className="space-y-3">
            {threads.map((thread) => (
              <div key={thread.id} className="space-y-2">
                {thread.blockKey && (
                  <div className="rounded-md bg-muted/40 p-2">
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                      {t("mrComments.onBlock")}
                    </p>
                    <p className="line-clamp-2 text-xs leading-6">
                      {thread.blockText ?? thread.blockKey}
                    </p>
                  </div>
                )}
                {renderComment(thread, true)}
                {thread.replies.map((reply) => renderComment(reply, false))}
              </div>
            ))}
          </div>
        )}

        {canParticipate && (
          <div className="space-y-2 border-t pt-4">
            {activeBlockKey && (
              <div className="flex items-center gap-2">
                <Badge variant="secondary" className="text-[10px]">
                  {t("mrComments.filterBlock")}
                </Badge>
                <Button size="sm" variant="ghost" className="h-7" onClick={onClearBlock}>
                  <X className="me-1 h-3.5 w-3.5" aria-hidden="true" />
                  {t("mrComments.clearFilter")}
                </Button>
              </div>
            )}
            <MentionTextarea
              workspaceId={workspaceId}
              value={body}
              onChange={setBody}
              rows={3}
              label={t("mrComments.title")}
            />
            <Button
              onClick={() => void submit()}
              loading={create.isPending}
              disabled={!body.trim()}
            >
              {t("mrComments.send")}
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
