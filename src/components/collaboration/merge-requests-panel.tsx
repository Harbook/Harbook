"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { GitPullRequest, Plus } from "lucide-react";
import { Link, useRouter } from "@/i18n/navigation";
import { ApiClientError } from "@/lib/api-client";
import { useToast } from "@/hooks/use-toast";
import { formatRelativeTime } from "@/lib/format";
import { EmptyState } from "@/components/shared/empty-state";
import { LoadingState } from "@/components/shared/loading-state";
import { ErrorState } from "@/components/shared/error-state";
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
import type { MemberOverview } from "@/hooks/use-collaboration";
import {
  useBranches,
  useCreateMergeRequest,
  useMergeRequests,
} from "@/hooks/use-collaboration-merge";

const STATUS_VARIANT: Record<
  string,
  "success" | "warning" | "destructive" | "secondary" | "outline"
> = {
  DRAFT: "secondary",
  OPEN: "outline",
  UNDER_REVIEW: "outline",
  CHANGES_REQUESTED: "warning",
  APPROVED: "success",
  REJECTED: "destructive",
  MERGED: "success",
  CLOSED: "secondary",
};

export interface MergeRequestsPanelProps {
  workspaceId: string;
  overview: MemberOverview;
}

export function MergeRequestsPanel({ workspaceId, overview }: MergeRequestsPanelProps) {
  const t = useTranslations("collaboration");
  const tCommon = useTranslations("common");
  const tRoot = useTranslations();
  const locale = useLocale();
  const toast = useToast();
  const router = useRouter();

  const caps = new Set<Capability>(overview.capabilities);
  const canCreate = caps.has("mr.create") && overview.settings.editing.branchesEnabled;

  const requests = useMergeRequests(workspaceId);
  const branches = useBranches(workspaceId, canCreate);
  const create = useCreateMergeRequest(workspaceId);

  const [open, setOpen] = useState(false);
  const [branchId, setBranchId] = useState("");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [reviewerId, setReviewerId] = useState("none");

  const available = (branches.data ?? []).filter(
    (branch) =>
      !branch.mergeRequest && (branch.status === "ACTIVE" || branch.status === "SUBMITTED"),
  );

  const onError = (error: unknown) =>
    toast.error(
      tRoot("errors.generic"),
      error instanceof ApiClientError ? error.message : undefined,
    );

  const submit = async () => {
    try {
      const request = await create.mutateAsync({
        branchId,
        title: title.trim(),
        description: description.trim() || undefined,
        reviewerIds: reviewerId === "none" ? [] : [reviewerId],
      });
      toast.success(t("mr.created"));
      setOpen(false);
      setTitle("");
      setDescription("");
      setBranchId("");
      setReviewerId("none");
      router.push(`/collaboration/${workspaceId}/merge-requests/${request.id}`);
    } catch (error) {
      onError(error);
    }
  };

  if (requests.isLoading) return <LoadingState />;
  if (requests.isError) return <ErrorState onRetry={() => void requests.refetch()} />;
  const items = requests.data ?? [];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold tracking-tight">
          {t("mr.title")}{" "}
          <span className="text-sm tabular-nums text-muted-foreground">({items.length})</span>
        </h2>
        {canCreate && (
          <Button size="sm" onClick={() => setOpen(true)} disabled={available.length === 0}>
            <Plus className="me-1.5 h-3.5 w-3.5" aria-hidden="true" />
            {t("mr.create")}
          </Button>
        )}
      </div>

      {items.length === 0 ? (
        <EmptyState icon={GitPullRequest} title={t("mr.empty")} description={t("mr.emptyDesc")} />
      ) : (
        <ul className="space-y-2">
          {items.map((request) => (
            <li key={request.id}>
              <Link
                href={`/collaboration/${workspaceId}/merge-requests/${request.id}`}
                className="block"
              >
                <Card className="ink-card-hover">
                  <CardContent className="flex flex-wrap items-center gap-3 p-4">
                    <GitPullRequest className="teal-text h-4 w-4 shrink-0" aria-hidden="true" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium">
                        <span className="tabular-nums text-muted-foreground">
                          #{request.number}
                        </span>{" "}
                        {request.title}
                      </p>
                      <p className="truncate text-[11px] text-muted-foreground">
                        {request.branch.name} → {request.branch.document?.title ?? "—"} ·{" "}
                        {request.author.name ?? request.author.username} ·{" "}
                        {formatRelativeTime(request.createdAt, locale)}
                      </p>
                    </div>
                    {request.conflictCount > 0 && (
                      <Badge variant="warning" className="text-[10px]">
                        {t("mr.conflicts", { count: request.conflictCount })}
                      </Badge>
                    )}
                    <Badge variant="outline" className="text-[10px] tabular-nums">
                      {request.approvals}/{request.requiredApprovals}
                    </Badge>
                    <Badge variant={STATUS_VARIANT[request.status] ?? "outline"}>
                      {t(`mr.status.${request.status}`)}
                    </Badge>
                  </CardContent>
                </Card>
              </Link>
            </li>
          ))}
        </ul>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{t("mr.create")}</DialogTitle>
          </DialogHeader>
          <Select value={branchId} onValueChange={setBranchId}>
            <SelectTrigger label={t("mr.branch")}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {available.map((branch) => (
                <SelectItem key={branch.id} value={branch.id}>
                  {branch.name} · {branch.document?.title ?? "—"}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Input
            label={t("mr.mrTitle")}
            value={title}
            onChange={(event) => setTitle(event.target.value)}
          />
          <Textarea
            label={t("mr.description")}
            rows={3}
            value={description}
            onChange={(event) => setDescription(event.target.value)}
          />
          <Select value={reviewerId} onValueChange={setReviewerId}>
            <SelectTrigger label={t("mr.reviewer")}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none">{tCommon("none")}</SelectItem>
              {overview.members.map((member) => (
                <SelectItem key={member.user.id} value={member.user.id}>
                  {member.user.name ?? member.user.username}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <div className="flex flex-wrap gap-2">
            {overview.members.slice(0, 6).map((member) => (
              <Avatar
                key={member.id}
                src={member.user.avatarUrl}
                name={member.user.name ?? member.user.username}
                size="xs"
              />
            ))}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>
              {tCommon("cancel")}
            </Button>
            <Button
              onClick={() => void submit()}
              loading={create.isPending}
              disabled={!branchId || !title.trim()}
            >
              {t("mr.submit")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
