"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Layers, PencilLine, Plus, ShieldCheck, Trash2, Users } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { ApiClientError } from "@/lib/api-client";
import { useToast } from "@/hooks/use-toast";
import { formatRelativeTime } from "@/lib/format";
import { EmptyState } from "@/components/shared/empty-state";
import { LoadingState } from "@/components/shared/loading-state";
import { ErrorState } from "@/components/shared/error-state";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Avatar } from "@/components/ui/avatar";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { Capability } from "@/config/collaboration";
import { CHAPTER_WORKFLOW_STATUSES } from "@/server/collaboration/collaboration-content.schemas";
import {
  useArchiveChapter,
  useCreateChapter,
  useSetChapterReviewers,
  useUpdateChapter,
  useWorkspaceChapters,
  type WorkspaceChapterRow,
} from "@/hooks/use-collaboration-content";
import type { MemberOverview as Overview } from "@/hooks/use-collaboration";

export interface ChaptersPanelProps {
  workspaceId: string;
  overview: Overview;
}

export function ChaptersPanel({ workspaceId, overview }: ChaptersPanelProps) {
  const t = useTranslations("collaboration");
  const tCommon = useTranslations("common");
  const tRoot = useTranslations();
  const locale = useLocale();
  const toast = useToast();

  const caps = new Set<Capability>(overview.capabilities);
  const canCreate = caps.has("chapter.create");
  const canAssign = caps.has("chapter.assign");
  const canEdit = caps.has("content.edit");

  const chapters = useWorkspaceChapters(workspaceId);
  const create = useCreateChapter(workspaceId);
  const update = useUpdateChapter(workspaceId);
  const setReviewers = useSetChapterReviewers(workspaceId);
  const archive = useArchiveChapter(workspaceId);

  const [createOpen, setCreateOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [freePreview, setFreePreview] = useState(false);
  const [reviewerTarget, setReviewerTarget] = useState<WorkspaceChapterRow | null>(null);
  const [selectedReviewers, setSelectedReviewers] = useState<string[]>([]);
  const [archiveTarget, setArchiveTarget] = useState<WorkspaceChapterRow | null>(null);

  const onError = (error: unknown) =>
    toast.error(
      tRoot("errors.generic"),
      error instanceof ApiClientError ? error.message : undefined,
    );

  const submitCreate = async () => {
    try {
      await create.mutateAsync({
        title: title.trim(),
        description: description.trim() || undefined,
        isFreePreview: freePreview,
      });
      toast.success(t("chapters.created"));
      setCreateOpen(false);
      setTitle("");
      setDescription("");
      setFreePreview(false);
    } catch (error) {
      onError(error);
    }
  };

  const openReviewers = (chapter: WorkspaceChapterRow) => {
    setReviewerTarget(chapter);
    setSelectedReviewers(chapter.reviewers.map((r) => r.user.id));
  };

  const saveReviewers = async () => {
    if (!reviewerTarget) return;
    try {
      await setReviewers.mutateAsync({ chapterId: reviewerTarget.id, userIds: selectedReviewers });
      toast.success(t("chapters.reviewersSaved"));
      setReviewerTarget(null);
    } catch (error) {
      onError(error);
    }
  };

  if (overview.workspace.targetType !== "BOOK") {
    return <EmptyState icon={Layers} title={t("chapters.articlesNote")} />;
  }
  if (chapters.isLoading) return <LoadingState />;
  if (chapters.isError) return <ErrorState onRetry={() => void chapters.refetch()} />;

  const items = chapters.data ?? [];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold tracking-tight">
          {t("chapters.title")}{" "}
          <span className="text-sm tabular-nums text-muted-foreground">({items.length})</span>
        </h2>
        {canCreate && (
          <Button size="sm" onClick={() => setCreateOpen(true)}>
            <Plus className="me-1.5 h-3.5 w-3.5" aria-hidden="true" />
            {t("chapters.create")}
          </Button>
        )}
      </div>

      {items.length === 0 ? (
        <EmptyState
          icon={Layers}
          title={t("chapters.empty")}
          description={t("chapters.emptyDesc")}
          action={
            canCreate ? (
              <Button onClick={() => setCreateOpen(true)}>{t("chapters.create")}</Button>
            ) : undefined
          }
        />
      ) : (
        <ul className="space-y-2">
          {items.map((chapter, index) => (
            <li key={chapter.id}>
              <Card>
                <CardContent className="space-y-3 p-4">
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="w-6 text-center text-sm font-bold tabular-nums text-muted-foreground">
                      {index + 1}
                    </span>
                    <div className="min-w-0 flex-1">
                      <Link
                        href={`/collaboration/${workspaceId}/chapters/${chapter.id}`}
                        className="block truncate font-medium hover:text-primary"
                      >
                        {chapter.title}
                      </Link>
                      <p className="text-[11px] tabular-nums text-muted-foreground">
                        {chapter.wordCount.toLocaleString(locale)} ·{" "}
                        {formatRelativeTime(chapter.updatedAt, locale)} ·{" "}
                        {t("chapters.revisions", { count: chapter.revisionCount })}
                      </p>
                    </div>
                    <Badge variant={chapter.status === "PUBLISHED" ? "success" : "secondary"}>
                      {chapter.status}
                    </Badge>
                    {canEdit ? (
                      <Select
                        value={chapter.workflowStatus}
                        onValueChange={(value) =>
                          update.mutate(
                            { chapterId: chapter.id, workflowStatus: value },
                            { onError },
                          )
                        }
                      >
                        <SelectTrigger
                          aria-label={t("chapters.workflow")}
                          className="h-9 w-[190px]"
                        >
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {CHAPTER_WORKFLOW_STATUSES.map((value) => (
                            <SelectItem key={value} value={value}>
                              {t(`chapters.status.${value}`)}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    ) : (
                      <Badge variant="outline">
                        {t(`chapters.status.${chapter.workflowStatus}`)}
                      </Badge>
                    )}
                    <div className="flex items-center gap-1">
                      <Button
                        asChild
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8"
                        aria-label={t("chapters.openEditor")}
                      >
                        <Link href={`/collaboration/${workspaceId}/chapters/${chapter.id}`}>
                          <PencilLine className="h-4 w-4" aria-hidden="true" />
                        </Link>
                      </Button>
                      {canAssign && (
                        <>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8"
                            aria-label={t("chapters.reviewers")}
                            onClick={() => openReviewers(chapter)}
                          >
                            <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                          </Button>
                          {chapter.status !== "PUBLISHED" && (
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-8 w-8 text-destructive"
                              aria-label={t("chapters.archive")}
                              onClick={() => setArchiveTarget(chapter)}
                            >
                              <Trash2 className="h-4 w-4" aria-hidden="true" />
                            </Button>
                          )}
                        </>
                      )}
                    </div>
                  </div>

                  {(chapter.reviewers.length > 0 || chapter.assignments.length > 0) && (
                    <div className="flex flex-wrap items-center gap-2 border-t pt-3 text-[11px]">
                      {chapter.reviewers.length > 0 && (
                        <span className="inline-flex items-center gap-1 text-muted-foreground">
                          <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                          {chapter.reviewers.map((r) => r.user.name ?? r.user.username).join("، ")}
                        </span>
                      )}
                      {chapter.assignments.map((a) => (
                        <Badge key={a.id} variant="outline" className="gap-1 text-[10px]">
                          <Users className="h-3 w-3" aria-hidden="true" />
                          {a.assignee.name ?? a.assignee.username} ·{" "}
                          {t(`assignments.status.${a.status}`)}
                        </Badge>
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>
            </li>
          ))}
        </ul>
      )}

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{t("chapters.create")}</DialogTitle>
          </DialogHeader>
          <Input
            label={t("chapters.chapterTitle")}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            autoFocus
          />
          <Textarea
            label={t("chapters.description")}
            hint={t("optional")}
            rows={3}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
          <Switch
            label={t("chapters.freePreview")}
            checked={freePreview}
            onCheckedChange={setFreePreview}
          />
          <DialogFooter>
            <Button variant="outline" onClick={() => setCreateOpen(false)}>
              {tCommon("cancel")}
            </Button>
            <Button
              onClick={() => void submitCreate()}
              loading={create.isPending}
              disabled={!title.trim()}
            >
              {tCommon("create")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={reviewerTarget !== null}
        onOpenChange={(open) => !open && setReviewerTarget(null)}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{t("chapters.reviewers")}</DialogTitle>
          </DialogHeader>
          <div className="max-h-[50dvh] space-y-1.5 overflow-y-auto">
            {overview.members.map((member) => (
              <label
                key={member.id}
                className="flex cursor-pointer items-center gap-2 rounded-md border px-3 py-2 text-sm"
              >
                <input
                  type="checkbox"
                  className="h-4 w-4 accent-[hsl(var(--primary))]"
                  checked={selectedReviewers.includes(member.user.id)}
                  onChange={() =>
                    setSelectedReviewers((prev) =>
                      prev.includes(member.user.id)
                        ? prev.filter((id) => id !== member.user.id)
                        : [...prev, member.user.id],
                    )
                  }
                />
                <Avatar
                  src={member.user.avatarUrl}
                  name={member.user.name ?? member.user.username}
                  size="xs"
                />
                <span className="truncate">{member.user.name ?? member.user.username}</span>
              </label>
            ))}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setReviewerTarget(null)}>
              {tCommon("cancel")}
            </Button>
            <Button onClick={() => void saveReviewers()} loading={setReviewers.isPending}>
              {tCommon("save")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={archiveTarget !== null}
        onOpenChange={(open) => !open && setArchiveTarget(null)}
        title={t("chapters.archive")}
        description={archiveTarget?.title}
        confirmLabel={t("chapters.archive")}
        destructive
        onConfirm={async () => {
          if (archiveTarget) {
            await archive.mutateAsync(archiveTarget.id).catch(onError);
            setArchiveTarget(null);
          }
        }}
      />
    </div>
  );
}
