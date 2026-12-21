"use client";

import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useLocale, useTranslations } from "next-intl";
import {
  AtSign,
  BookOpen,
  Check,
  FileText,
  FileMinus2,
  ClipboardList,
  Mail,
  Plus,
  Users,
  X,
} from "lucide-react";
import { Link, useRouter } from "@/i18n/navigation";
import { api, ApiClientError } from "@/lib/api-client";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { LoadingState } from "@/components/shared/loading-state";
import { ErrorState } from "@/components/shared/error-state";
import { useToast } from "@/hooks/use-toast";
import { formatDate, formatRelativeTime } from "@/lib/format";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  useCreateWorkspace,
  useMyInvitations,
  useMyWorkspaces,
  useRespondInvitation,
  type MyInvitation,
} from "@/hooks/use-collaboration";
import { useMyAssignments } from "@/hooks/use-collaboration-content";
import { useMyMentions } from "@/hooks/use-collaboration-discussions";
import { useMyWithdrawals } from "@/hooks/use-collaboration-withdrawals";

interface ContentOption {
  id: string;
  title: string;
  status: string;
}

export default function CollaborationPage() {
  const t = useTranslations("collaboration");
  const tCommon = useTranslations("common");
  const tRoot = useTranslations();
  const locale = useLocale();
  const toast = useToast();
  const router = useRouter();

  const [createOpen, setCreateOpen] = useState(false);
  const [selected, setSelected] = useState("");

  const workspaces = useMyWorkspaces();
  const invitations = useMyInvitations();
  const myAssignments = useMyAssignments();
  const mentions = useMyMentions();
  const myWithdrawals = useMyWithdrawals();
  const openWithdrawals = (myWithdrawals.data?.items ?? []).filter(
    (row) => row.status === "PENDING" || row.status === "UNDER_REVIEW" || row.status === "APPROVED",
  );
  const openAssignments = (myAssignments.data ?? []).filter(
    (a) => a.status !== "COMPLETED" && a.status !== "CANCELLED",
  );
  const createWorkspace = useCreateWorkspace();

  const myBooks = useQuery({
    queryKey: ["collaboration", "my-books"],
    queryFn: () => api.getPage<ContentOption>("/books", { query: { mine: true, pageSize: 50 } }),
    enabled: createOpen,
  });
  const myArticles = useQuery({
    queryKey: ["collaboration", "my-articles"],
    queryFn: () => api.getPage<ContentOption>("/articles", { query: { mine: true, pageSize: 50 } }),
    enabled: createOpen,
  });

  const options = useMemo(
    () => [
      ...(myBooks.data?.items ?? []).map((book) => ({
        value: `BOOK:${book.id}`,
        label: book.title,
      })),
      ...(myArticles.data?.items ?? []).map((article) => ({
        value: `ARTICLE:${article.id}`,
        label: article.title,
      })),
    ],
    [myBooks.data, myArticles.data],
  );

  const onError = (error: unknown) =>
    toast.error(
      tRoot("errors.generic"),
      error instanceof ApiClientError ? error.message : undefined,
    );

  const create = async () => {
    const [type, id] = selected.split(":");
    if (!id) return;
    try {
      const workspace = await createWorkspace.mutateAsync(
        type === "BOOK" ? { bookId: id } : { articleId: id },
      );
      toast.success(t("created"));
      setCreateOpen(false);
      router.push(`/collaboration/${workspace.id}`);
    } catch (error) {
      onError(error);
    }
  };

  if (workspaces.isLoading) return <LoadingState />;
  if (workspaces.isError) return <ErrorState onRetry={() => void workspaces.refetch()} />;

  const items = workspaces.data ?? [];
  const invites = invitations.data ?? [];

  return (
    <div className="space-y-8">
      <PageHeader
        title={t("title")}
        description={t("subtitle")}
        actions={
          <div className="flex flex-wrap gap-2">
            <Button asChild size="sm" variant="outline">
              <Link href="/collaboration/preferences">{t("discovery.pageTitle")}</Link>
            </Button>
            <Button onClick={() => setCreateOpen(true)}>
              <Plus className="me-2 h-4 w-4" aria-hidden="true" />
              {t("createWorkspace")}
            </Button>
          </div>
        }
      />

      {openAssignments.length > 0 && (
        <section className="space-y-3">
          <h2 className="flex items-center gap-2 text-lg font-semibold tracking-tight">
            <ClipboardList className="amber-text h-4 w-4" aria-hidden="true" />
            {t("assignments.myWork")}
          </h2>
          <ul className="space-y-2">
            {openAssignments.slice(0, 5).map((assignment) => (
              <li key={assignment.id}>
                <Link
                  href={
                    assignment.chapter && assignment.workspace
                      ? `/collaboration/${assignment.workspace.id}/chapters/${assignment.chapter.id}`
                      : `/collaboration/${assignment.workspace?.id ?? ""}`
                  }
                  className="block"
                >
                  <Card className="ink-card-hover">
                    <CardContent className="flex flex-wrap items-center gap-3 p-4">
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium">{assignment.title}</p>
                        <p className="truncate text-xs text-muted-foreground">
                          {assignment.workspace?.projectTitle ?? ""}
                          {assignment.deadline &&
                            ` · ${t("assignments.deadline")}: ${formatDate(assignment.deadline, locale)}`}
                        </p>
                      </div>
                      <Badge variant="outline">
                        {t(`assignments.status.${assignment.status}`)}
                      </Badge>
                    </CardContent>
                  </Card>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {openWithdrawals.length > 0 && (
        <section className="space-y-3">
          <h2 className="flex items-center gap-2 text-lg font-semibold tracking-tight">
            <FileMinus2 className="amber-text h-4 w-4" aria-hidden="true" />
            {t("withdrawals.myRequests")}
          </h2>
          <ul className="space-y-2">
            {openWithdrawals.map((row) => (
              <li key={row.id}>
                <Link
                  href={`/collaboration/${row.workspaceId}?tab=withdrawals&request=${row.id}`}
                  className="block"
                >
                  <Card className="ink-card-hover">
                    <CardContent className="flex flex-wrap items-center gap-3 p-4">
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium">{row.targetSummary}</p>
                        <p className="truncate text-xs text-muted-foreground">{row.projectTitle}</p>
                      </div>
                      <Badge variant="outline">{t(`withdrawals.status.${row.status}`)}</Badge>
                    </CardContent>
                  </Card>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {(mentions.data?.items.length ?? 0) > 0 && (
        <section className="space-y-3">
          <h2 className="flex items-center gap-2 text-lg font-semibold tracking-tight">
            <AtSign className="teal-text h-4 w-4" aria-hidden="true" />
            {t("mentions.title")}
          </h2>
          <ul className="space-y-2">
            {mentions.data!.items.map((mention) => (
              <li key={mention.id}>
                <Link
                  href={
                    mention.mergeRequestId
                      ? `/collaboration/${mention.workspaceId}/merge-requests/${mention.mergeRequestId}`
                      : `/collaboration/${mention.workspaceId}?tab=discussions${mention.threadId ? `&thread=${mention.threadId}` : ""}`
                  }
                  className="block"
                >
                  <Card className="ink-card-hover">
                    <CardContent className="space-y-1 p-4">
                      <p className="text-xs text-muted-foreground">
                        {mention.comment.author.name ?? mention.comment.author.username} ·{" "}
                        {mention.projectTitle}
                      </p>
                      <p className="line-clamp-2 text-sm">{mention.comment.body}</p>
                    </CardContent>
                  </Card>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {invites.length > 0 && (
        <section className="space-y-3">
          <h2 className="flex items-center gap-2 text-lg font-semibold tracking-tight">
            <Mail className="teal-text h-4 w-4" aria-hidden="true" />
            {t("myInvitations")}
          </h2>
          <ul className="space-y-2">
            {invites.map((invitation) => (
              <InvitationRow key={invitation.id} invitation={invitation} />
            ))}
          </ul>
        </section>
      )}

      {items.length === 0 ? (
        <EmptyState
          icon={Users}
          title={t("empty")}
          description={t("emptyDesc")}
          action={<Button onClick={() => setCreateOpen(true)}>{t("createWorkspace")}</Button>}
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((workspace) => {
            const Icon = workspace.targetType === "BOOK" ? BookOpen : FileText;
            return (
              <Link key={workspace.id} href={`/collaboration/${workspace.id}`} className="group">
                <Card className="ink-card-hover h-full">
                  <CardContent className="space-y-3 p-5">
                    <div className="flex items-center gap-2">
                      <Badge variant="outline" className="gap-1 text-[10px]">
                        <Icon className="h-3 w-3" aria-hidden="true" />
                        {workspace.targetType === "BOOK" ? t("book") : t("article")}
                      </Badge>
                      {workspace.isOwner ? (
                        <Badge variant="secondary">{t("roles.OWNER")}</Badge>
                      ) : workspace.myRole ? (
                        <Badge variant="outline">{workspace.myRole}</Badge>
                      ) : null}
                    </div>
                    <h3 className="line-clamp-2 font-semibold leading-snug group-hover:text-primary">
                      {workspace.content?.title ?? t("untitledProject")}
                    </h3>
                    <div className="flex items-center justify-between text-xs text-muted-foreground">
                      <span className="inline-flex items-center gap-1 tabular-nums">
                        <Users className="h-3.5 w-3.5" aria-hidden="true" />
                        {workspace.memberCount}
                      </span>
                      <span>{formatRelativeTime(workspace.updatedAt, locale)}</span>
                    </div>
                  </CardContent>
                </Card>
              </Link>
            );
          })}
        </div>
      )}

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{t("createWorkspace")}</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">{t("selectContent")}</p>
          {myBooks.isLoading || myArticles.isLoading ? (
            <LoadingState />
          ) : options.length === 0 ? (
            <p className="py-4 text-center text-sm text-muted-foreground">{t("noContent")}</p>
          ) : (
            <Select value={selected} onValueChange={setSelected}>
              <SelectTrigger label={t("selectContent")}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {options.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    <span className="inline-flex items-center gap-2">
                      {option.value.startsWith("BOOK") ? (
                        <BookOpen className="h-4 w-4 text-amber-500" aria-hidden="true" />
                      ) : (
                        <FileText className="h-4 w-4 text-teal-500" aria-hidden="true" />
                      )}
                      {option.label}
                    </span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setCreateOpen(false)}>
              {tCommon("cancel")}
            </Button>
            <Button
              onClick={() => void create()}
              loading={createWorkspace.isPending}
              disabled={!selected}
            >
              {t("enable")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function InvitationRow({ invitation }: { invitation: MyInvitation }) {
  const t = useTranslations("collaboration");
  const tRoot = useTranslations();
  const locale = useLocale();
  const toast = useToast();
  const router = useRouter();
  const respond = useRespondInvitation();

  const answer = async (accept: boolean) => {
    try {
      const result = await respond.mutateAsync({ invitationId: invitation.id, accept });
      toast.success(accept ? t("accepted") : t("declined"));
      if (accept) router.push(`/collaboration/${result.workspaceId}`);
    } catch (error) {
      toast.error(
        tRoot("errors.generic"),
        error instanceof ApiClientError ? error.message : undefined,
      );
    }
  };

  return (
    <li>
      <Card>
        <CardContent className="flex flex-wrap items-center gap-3 p-4">
          <Avatar
            src={invitation.inviter.avatarUrl}
            name={invitation.inviter.name ?? invitation.inviter.username}
            size="sm"
          />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium">
              {invitation.workspace.content?.title ?? t("untitledProject")}
            </p>
            <p className="text-xs text-muted-foreground">
              {t("invitedBy")} {invitation.inviter.name ?? invitation.inviter.username} ·{" "}
              {t(`roles.${invitation.role}`)} · {t("expires")}{" "}
              {formatDate(invitation.expiresAt, locale)}
            </p>
            {invitation.message && (
              <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">
                “{invitation.message}”
              </p>
            )}
          </div>
          <div className="flex gap-2">
            <Button
              size="sm"
              onClick={() => void answer(true)}
              loading={respond.isPending && respond.variables?.accept === true}
            >
              <Check className="me-1.5 h-3.5 w-3.5" aria-hidden="true" />
              {t("accept")}
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => void answer(false)}
              disabled={respond.isPending}
            >
              <X className="me-1.5 h-3.5 w-3.5" aria-hidden="true" />
              {t("decline")}
            </Button>
          </div>
        </CardContent>
      </Card>
    </li>
  );
}
