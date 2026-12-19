"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { CalendarClock, ClipboardList, Plus, X } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { ApiClientError } from "@/lib/api-client";
import { useToast } from "@/hooks/use-toast";
import { formatDate } from "@/lib/format";
import { EmptyState } from "@/components/shared/empty-state";
import { LoadingState } from "@/components/shared/loading-state";
import { ErrorState } from "@/components/shared/error-state";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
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
import { ASSIGNMENT_PRIORITIES } from "@/server/collaboration/collaboration-content.schemas";
import {
  useCancelAssignment,
  useCreateAssignment,
  useTransitionAssignment,
  useWorkspaceAssignments,
  useWorkspaceChapters,
  type AssignmentRow,
} from "@/hooks/use-collaboration-content";
import type { MemberOverview } from "@/hooks/use-collaboration";

const PRIORITY_VARIANT: Record<string, "secondary" | "outline" | "warning" | "destructive"> = {
  LOW: "outline",
  NORMAL: "secondary",
  HIGH: "warning",
  URGENT: "destructive",
};

export interface AssignmentsPanelProps {
  workspaceId: string;
  overview: MemberOverview;
  viewerId: string;
}

export function AssignmentsPanel({ workspaceId, overview, viewerId }: AssignmentsPanelProps) {
  const t = useTranslations("collaboration");
  const tCommon = useTranslations("common");
  const tRoot = useTranslations();
  const locale = useLocale();
  const toast = useToast();

  const caps = new Set<Capability>(overview.capabilities);
  const canAssign = caps.has("chapter.assign");
  const canReview = caps.has("review.approve") || canAssign;

  const assignments = useWorkspaceAssignments(workspaceId);
  const chapters = useWorkspaceChapters(workspaceId, overview.workspace.targetType === "BOOK");
  const create = useCreateAssignment(workspaceId);
  const transition = useTransitionAssignment(workspaceId);
  const cancel = useCancelAssignment(workspaceId);

  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({
    title: "",
    chapterId: "none",
    assigneeId: "",
    reviewerId: "none",
    description: "",
    deliverables: "",
    instructions: "",
    deadline: "",
    priority: "NORMAL",
  });
  const [cancelTarget, setCancelTarget] = useState<AssignmentRow | null>(null);

  const onError = (error: unknown) =>
    toast.error(
      tRoot("errors.generic"),
      error instanceof ApiClientError ? error.message : undefined,
    );

  const submit = async () => {
    try {
      await create.mutateAsync({
        title: form.title.trim(),
        chapterId: form.chapterId === "none" ? null : form.chapterId,
        assigneeId: form.assigneeId,
        reviewerId: form.reviewerId === "none" ? null : form.reviewerId,
        description: form.description.trim() || undefined,
        deliverables: form.deliverables.trim() || undefined,
        instructions: form.instructions.trim() || undefined,
        deadline: form.deadline ? new Date(form.deadline).toISOString() : null,
        priority: form.priority,
      });
      toast.success(t("assignments.created"));
      setOpen(false);
      setForm({
        title: "",
        chapterId: "none",
        assigneeId: "",
        reviewerId: "none",
        description: "",
        deliverables: "",
        instructions: "",
        deadline: "",
        priority: "NORMAL",
      });
    } catch (error) {
      onError(error);
    }
  };

  const act = (assignmentId: string, status: string) =>
    transition.mutate(
      { assignmentId, status },
      {
        onSuccess: () => toast.success(t("assignments.updated")),
        onError,
      },
    );

  if (assignments.isLoading) return <LoadingState />;
  if (assignments.isError) return <ErrorState onRetry={() => void assignments.refetch()} />;
  const items = assignments.data ?? [];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold tracking-tight">
          {t("assignments.title")}{" "}
          <span className="text-sm tabular-nums text-muted-foreground">({items.length})</span>
        </h2>
        {canAssign && (
          <Button size="sm" onClick={() => setOpen(true)}>
            <Plus className="me-1.5 h-3.5 w-3.5" aria-hidden="true" />
            {t("assignments.create")}
          </Button>
        )}
      </div>

      {items.length === 0 ? (
        <EmptyState
          icon={ClipboardList}
          title={t("assignments.empty")}
          description={t("assignments.emptyDesc")}
        />
      ) : (
        <ul className="space-y-2">
          {items.map((assignment) => {
            const mine = assignment.assignee.id === viewerId;
            const closed = assignment.status === "COMPLETED" || assignment.status === "CANCELLED";
            return (
              <li key={assignment.id}>
                <Card>
                  <CardContent className="space-y-3 p-4">
                    <div className="flex flex-wrap items-center gap-3">
                      <Avatar
                        src={assignment.assignee.avatarUrl}
                        name={assignment.assignee.name ?? assignment.assignee.username}
                        size="sm"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-medium">{assignment.title}</p>
                        <p className="text-[11px] text-muted-foreground">
                          {assignment.assignee.name ?? assignment.assignee.username}
                          {assignment.chapter && (
                            <>
                              {" "}
                              ·{" "}
                              <Link
                                href={`/collaboration/${workspaceId}/chapters/${assignment.chapter.id}`}
                                className="text-primary hover:underline"
                              >
                                {assignment.chapter.title}
                              </Link>
                            </>
                          )}
                        </p>
                      </div>
                      <Badge variant={PRIORITY_VARIANT[assignment.priority] ?? "secondary"}>
                        {t(`assignments.priority.${assignment.priority}`)}
                      </Badge>
                      <Badge variant={assignment.status === "COMPLETED" ? "success" : "outline"}>
                        {t(`assignments.status.${assignment.status}`)}
                      </Badge>
                    </div>

                    {assignment.description && (
                      <p className="text-xs leading-6 text-muted-foreground">
                        {assignment.description}
                      </p>
                    )}
                    {assignment.deadline && (
                      <p className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
                        <CalendarClock className="h-3 w-3" aria-hidden="true" />
                        {t("assignments.deadline")}: {formatDate(assignment.deadline, locale)}
                      </p>
                    )}

                    {!closed && (
                      <div className="flex flex-wrap gap-2 border-t pt-3">
                        {mine && assignment.status === "PENDING" && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => act(assignment.id, "IN_PROGRESS")}
                            loading={transition.isPending}
                          >
                            {t("assignments.start")}
                          </Button>
                        )}
                        {mine &&
                          (assignment.status === "IN_PROGRESS" ||
                            assignment.status === "CHANGES_REQUESTED") && (
                            <Button
                              size="sm"
                              onClick={() => act(assignment.id, "SUBMITTED")}
                              loading={transition.isPending}
                            >
                              {t("assignments.submit")}
                            </Button>
                          )}
                        {canReview && assignment.status === "SUBMITTED" && (
                          <>
                            <Button
                              size="sm"
                              onClick={() => act(assignment.id, "COMPLETED")}
                              loading={transition.isPending}
                            >
                              {t("assignments.approve")}
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => act(assignment.id, "CHANGES_REQUESTED")}
                              disabled={transition.isPending}
                            >
                              {t("assignments.requestChanges")}
                            </Button>
                          </>
                        )}
                        {assignment.chapter && (
                          <Button asChild size="sm" variant="ghost">
                            <Link
                              href={`/collaboration/${workspaceId}/chapters/${assignment.chapter.id}`}
                            >
                              {t("chapters.openEditor")}
                            </Link>
                          </Button>
                        )}
                        {canAssign && (
                          <Button
                            size="sm"
                            variant="ghost"
                            className="text-destructive"
                            onClick={() => setCancelTarget(assignment)}
                          >
                            <X className="me-1 h-3.5 w-3.5" aria-hidden="true" />
                            {t("assignments.cancel")}
                          </Button>
                        )}
                      </div>
                    )}
                  </CardContent>
                </Card>
              </li>
            );
          })}
        </ul>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{t("assignments.create")}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <Input
              label={t("assignments.assignmentTitle")}
              value={form.title}
              onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
            />
            {overview.workspace.targetType === "BOOK" && (
              <Select
                value={form.chapterId}
                onValueChange={(v) => setForm((f) => ({ ...f, chapterId: v }))}
              >
                <SelectTrigger label={t("assignments.chapter")}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">{t("assignments.wholeProject")}</SelectItem>
                  {(chapters.data ?? []).map((chapter) => (
                    <SelectItem key={chapter.id} value={chapter.id}>
                      {chapter.title}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
            <Select
              value={form.assigneeId}
              onValueChange={(v) => setForm((f) => ({ ...f, assigneeId: v }))}
            >
              <SelectTrigger label={t("assignments.assignee")}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {overview.members.map((m) => (
                  <SelectItem key={m.user.id} value={m.user.id}>
                    {m.user.name ?? m.user.username}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select
              value={form.reviewerId}
              onValueChange={(v) => setForm((f) => ({ ...f, reviewerId: v }))}
            >
              <SelectTrigger label={t("assignments.reviewer")}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">{tCommon("none")}</SelectItem>
                {overview.members.map((m) => (
                  <SelectItem key={m.user.id} value={m.user.id}>
                    {m.user.name ?? m.user.username}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select
              value={form.priority}
              onValueChange={(v) => setForm((f) => ({ ...f, priority: v }))}
            >
              <SelectTrigger label={t("assignments.priorityLabel")}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {ASSIGNMENT_PRIORITIES.map((p) => (
                  <SelectItem key={p} value={p}>
                    {t(`assignments.priority.${p}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Input
              label={t("assignments.deadline")}
              type="datetime-local"
              value={form.deadline}
              onChange={(e) => setForm((f) => ({ ...f, deadline: e.target.value }))}
            />
            <Textarea
              label={t("assignments.description")}
              rows={2}
              value={form.description}
              onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
            />
            <Textarea
              label={t("assignments.deliverables")}
              rows={2}
              value={form.deliverables}
              onChange={(e) => setForm((f) => ({ ...f, deliverables: e.target.value }))}
            />
            <Textarea
              label={t("assignments.instructions")}
              rows={2}
              value={form.instructions}
              onChange={(e) => setForm((f) => ({ ...f, instructions: e.target.value }))}
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>
              {tCommon("cancel")}
            </Button>
            <Button
              onClick={() => void submit()}
              loading={create.isPending}
              disabled={!form.title.trim() || !form.assigneeId}
            >
              {tCommon("create")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={cancelTarget !== null}
        onOpenChange={(o) => !o && setCancelTarget(null)}
        title={t("assignments.cancel")}
        description={cancelTarget?.title}
        confirmLabel={t("assignments.cancel")}
        destructive
        onConfirm={async () => {
          if (cancelTarget) {
            await cancel.mutateAsync(cancelTarget.id).catch(onError);
            setCancelTarget(null);
          }
        }}
      />
    </div>
  );
}
