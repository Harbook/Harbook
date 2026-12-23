"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { GitBranch, PencilLine, Plus, Trash2 } from "lucide-react";
import { Link, useRouter } from "@/i18n/navigation";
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
import type { MemberOverview } from "@/hooks/use-collaboration";
import { useWorkspaceChapters } from "@/hooks/use-collaboration-content";
import {
  useAbandonBranch,
  useBranches,
  useCreateBranch,
  type BranchRow,
} from "@/hooks/use-collaboration-merge";

export interface BranchesPanelProps {
  workspaceId: string;
  overview: MemberOverview;
}

export function BranchesPanel({ workspaceId, overview }: BranchesPanelProps) {
  const t = useTranslations("collaboration");
  const tCommon = useTranslations("common");
  const tRoot = useTranslations();
  const locale = useLocale();
  const toast = useToast();
  const router = useRouter();

  const caps = new Set<Capability>(overview.capabilities);
  const canCreate = caps.has("branch.create") && overview.settings.editing.branchesEnabled;
  const isBook = overview.workspace.targetType === "BOOK";

  const branches = useBranches(workspaceId);
  const chapters = useWorkspaceChapters(workspaceId, isBook && canCreate);
  const create = useCreateBranch(workspaceId);
  const abandon = useAbandonBranch(workspaceId);

  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [documentId, setDocumentId] = useState(isBook ? "" : (overview.content?.id ?? ""));
  const [target, setTarget] = useState<BranchRow | null>(null);

  const onError = (error: unknown) =>
    toast.error(
      tRoot("errors.generic"),
      error instanceof ApiClientError ? error.message : undefined,
    );

  const submit = async () => {
    try {
      const branch = await create.mutateAsync({
        ...(isBook ? { chapterId: documentId } : { articleId: documentId }),
        name: name.trim().toLowerCase(),
      });
      toast.success(t("branches.created"));
      setOpen(false);
      setName("");
      router.push(`/collaboration/${workspaceId}/branches/${branch.id}`);
    } catch (error) {
      onError(error);
    }
  };

  if (branches.isLoading) return <LoadingState />;
  if (branches.isError) return <ErrorState onRetry={() => void branches.refetch()} />;
  const items = branches.data ?? [];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold tracking-tight">
          {t("branches.title")}{" "}
          <span className="text-sm tabular-nums text-muted-foreground">({items.length})</span>
        </h2>
        {canCreate && (
          <Button size="sm" onClick={() => setOpen(true)}>
            <Plus className="me-1.5 h-3.5 w-3.5" aria-hidden="true" />
            {t("branches.create")}
          </Button>
        )}
      </div>

      {!overview.settings.editing.branchesEnabled && (
        <p className="rounded-lg border bg-muted/30 p-3 text-xs text-muted-foreground">
          {t("branches.disabled")}
        </p>
      )}

      {items.length === 0 ? (
        <EmptyState
          icon={GitBranch}
          title={t("branches.empty")}
          description={t("branches.emptyDesc")}
          action={
            canCreate ? (
              <Button onClick={() => setOpen(true)}>{t("branches.create")}</Button>
            ) : undefined
          }
        />
      ) : (
        <ul className="space-y-2">
          {items.map((branch) => (
            <li key={branch.id}>
              <Card>
                <CardContent className="flex flex-wrap items-center gap-3 p-4">
                  <GitBranch className="teal-text h-4 w-4 shrink-0" aria-hidden="true" />
                  <div className="min-w-0 flex-1">
                    <Link
                      href={`/collaboration/${workspaceId}/branches/${branch.id}`}
                      className="block truncate font-medium hover:text-primary"
                    >
                      {branch.name}
                    </Link>
                    <p className="truncate text-[11px] text-muted-foreground">
                      {branch.document?.title ?? "—"} ·{" "}
                      {branch.createdBy.name ?? branch.createdBy.username} ·{" "}
                      {formatRelativeTime(branch.updatedAt, locale)}
                    </p>
                  </div>
                  <Badge
                    variant={
                      branch.status === "MERGED"
                        ? "success"
                        : branch.status === "ABANDONED"
                          ? "secondary"
                          : "outline"
                    }
                  >
                    {t(`branches.status.${branch.status}`)}
                  </Badge>
                  {branch.mergeRequest && (
                    <Button asChild size="sm" variant="outline">
                      <Link
                        href={`/collaboration/${workspaceId}/merge-requests/${branch.mergeRequest.id}`}
                      >
                        #{branch.mergeRequest.number}
                      </Link>
                    </Button>
                  )}
                  <Button
                    asChild
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8"
                    aria-label={t("branches.openEditor")}
                  >
                    <Link href={`/collaboration/${workspaceId}/branches/${branch.id}`}>
                      <PencilLine className="h-4 w-4" aria-hidden="true" />
                    </Link>
                  </Button>
                  {(branch.status === "ACTIVE" || branch.status === "SUBMITTED") &&
                    branch.createdBy.id === overview.owner.id && (
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 text-destructive"
                        aria-label={t("branches.abandon")}
                        onClick={() => setTarget(branch)}
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </Button>
                    )}
                </CardContent>
              </Card>
            </li>
          ))}
        </ul>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{t("branches.create")}</DialogTitle>
          </DialogHeader>
          {isBook ? (
            <Select value={documentId} onValueChange={setDocumentId}>
              <SelectTrigger label={t("branches.document")}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(chapters.data ?? []).map((chapter) => (
                  <SelectItem key={chapter.id} value={chapter.id}>
                    {chapter.title}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : (
            <p className="text-sm text-muted-foreground">{overview.content?.title}</p>
          )}
          <Input
            label={t("branches.name")}
            hint={t("branches.nameHint")}
            value={name}
            dir="ltr"
            onChange={(event) => setName(event.target.value)}
            placeholder="feature/chapter-2-rewrite"
          />
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>
              {tCommon("cancel")}
            </Button>
            <Button
              onClick={() => void submit()}
              loading={create.isPending}
              disabled={!name.trim() || !documentId}
            >
              {tCommon("create")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={target !== null}
        onOpenChange={(value) => !value && setTarget(null)}
        title={t("branches.abandon")}
        description={target?.name}
        confirmLabel={t("branches.abandon")}
        destructive
        onConfirm={async () => {
          if (target) {
            await abandon.mutateAsync(target.id).catch(onError);
            setTarget(null);
          }
        }}
      />
    </div>
  );
}
