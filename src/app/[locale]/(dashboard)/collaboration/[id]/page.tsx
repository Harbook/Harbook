"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { useTranslations } from "next-intl";
import {
  Activity,
  BookOpen,
  ExternalLink,
  FileText,
  Layers,
  Mail,
  Send,
  UserPlus,
  Users,
} from "lucide-react";
import { Link } from "@/i18n/navigation";
import { ApiClientError } from "@/lib/api-client";
import { LoadingState } from "@/components/shared/loading-state";
import { ErrorState } from "@/components/shared/error-state";
import { EmptyState } from "@/components/shared/empty-state";
import { useToast } from "@/hooks/use-toast";
import { formatCompact } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Avatar } from "@/components/ui/avatar";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Pagination } from "@/components/ui/pagination";
import { ASSIGNABLE_ROLES, type AssignableRole, type Capability } from "@/config/collaboration";
import {
  useJoinRequests,
  useRequestToJoin,
  useReviewJoinRequest,
  useWorkspace,
  useWorkspaceActivity,
  type PublicOverview,
} from "@/hooks/use-collaboration";
import { ActivityFeed } from "@/components/collaboration/activity-feed";
import { MembersPanel } from "@/components/collaboration/members-panel";
import { WorkspaceSettingsPanel } from "@/components/collaboration/workspace-settings";
import { InviteDialog } from "@/components/collaboration/invite-dialog";
import { ChaptersPanel } from "@/components/collaboration/chapters-panel";
import { AssignmentsPanel } from "@/components/collaboration/assignments-panel";
import { useAuth } from "@/hooks/use-auth";
import { DiscussionsPanel } from "@/components/collaboration/discussions-panel";
import { BranchesPanel } from "@/components/collaboration/branches-panel";
import { MergeRequestsPanel } from "@/components/collaboration/merge-requests-panel";
import { ContributionsPanel } from "@/components/collaboration/contributions-panel";
import { CreditsPanel } from "@/components/collaboration/credits-panel";
import { ReadinessPanel } from "@/components/collaboration/readiness-panel";
import { WithdrawalsPanel } from "@/components/collaboration/withdrawals-panel";
import { RevenuePanel } from "@/components/collaboration/revenue-panel";
import { OpportunityPanel } from "@/components/collaboration/opportunity-panel";
import { ApplicationsInbox } from "@/components/collaboration/applications-inbox";
import { SuggestedContributors } from "@/components/collaboration/suggested-contributors";

type Tab =
  | "overview"
  | "content"
  | "assignments"
  | "branches"
  | "mergeRequests"
  | "discussions"
  | "attribution"
  | "readiness"
  | "withdrawals"
  | "revenue"
  | "opportunity"
  | "applications"
  | "suggested"
  | "members"
  | "requests"
  | "activity"
  | "settings";

export default function WorkspacePage() {
  const { id } = useParams<{ id: string }>();
  const t = useTranslations("collaboration");
  const workspace = useWorkspace(id);
  const { user } = useAuth();
  const [tab, setTab] = useState<Tab>("overview");
  const [inviteOpen, setInviteOpen] = useState(false);

  const [initialThread, setInitialThread] = useState<string | null>(null);
  const [initialRequest, setInitialRequest] = useState<string | null>(null);
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const tab = params.get("tab");
    const thread = params.get("thread");
    if (tab === "discussions") setTab("discussions");
    if (thread) setInitialThread(thread);
    const request = params.get("request");
    if (request) {
      setInitialRequest(request);
      setTab("withdrawals");
    }
  }, []);

  if (workspace.isLoading) return <LoadingState />;
  if (workspace.isError || !workspace.data)
    return <ErrorState onRetry={() => void workspace.refetch()} />;

  if (workspace.data.visibility === "public") {
    return <PublicJoinView workspaceId={id} overview={workspace.data} />;
  }

  const overview = workspace.data;
  const caps = new Set<Capability>(overview.capabilities);
  const Icon = overview.workspace.targetType === "BOOK" ? BookOpen : FileText;
  const contentHref = overview.content
    ? overview.workspace.targetType === "BOOK"
      ? `/books/${overview.content.slug}`
      : `/articles/${overview.content.slug}`
    : null;

  const tabs: Array<{ key: Tab; label: string; visible: boolean }> = [
    { key: "overview", label: t("tabs.overview"), visible: true },
    { key: "content", label: t("tabs.content"), visible: overview.workspace.targetType === "BOOK" },
    { key: "assignments", label: t("tabs.assignments"), visible: true },
    {
      key: "branches",
      label: t("tabs.branches"),
      visible: overview.settings.editing.branchesEnabled,
    },
    {
      key: "mergeRequests",
      label: t("tabs.mergeRequests"),
      visible: overview.settings.editing.branchesEnabled,
    },
    { key: "discussions", label: t("tabs.discussions"), visible: true },
    { key: "attribution", label: t("tabs.attribution"), visible: true },
    { key: "readiness", label: t("tabs.readiness"), visible: true },
    { key: "revenue", label: t("tabs.revenue"), visible: overview.isOwner },
    { key: "opportunity", label: t("tabs.opportunity"), visible: overview.isOwner },
    { key: "applications", label: t("tabs.applications"), visible: caps.has("application.review") },
    { key: "suggested", label: t("tabs.suggested"), visible: caps.has("members.invite") },
    { key: "withdrawals", label: t("tabs.withdrawals"), visible: true },
    { key: "members", label: t("tabs.members"), visible: true },
    { key: "requests", label: t("tabs.requests"), visible: caps.has("membership.review") },
    { key: "activity", label: t("tabs.activity"), visible: true },
    { key: "settings", label: t("tabs.settings"), visible: caps.has("workspace.settings") },
  ];

  const stats = [
    { key: "members", label: t("stats.members"), value: overview.counts.members, icon: Users },
    {
      key: "invites",
      label: t("stats.pendingInvites"),
      value: overview.counts.pendingInvitations,
      icon: Mail,
    },
    {
      key: "requests",
      label: t("stats.pendingRequests"),
      value: overview.counts.pendingJoinRequests,
      icon: UserPlus,
    },
    ...(overview.workspace.targetType === "BOOK"
      ? [
          {
            key: "chapters",
            label: t("stats.chapters"),
            value: overview.counts.chapters,
            icon: Layers,
          },
        ]
      : []),
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <Card className="ink-card grain overflow-hidden">
        <div className="h-1.5 bg-gradient-to-r from-[hsl(var(--ink))] via-[hsl(var(--amber))] to-[hsl(var(--teal))]" />
        <CardContent className="flex flex-wrap items-center gap-4 p-6">
          {overview.content?.coverImageUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={overview.content.coverImageUrl}
              alt=""
              className="h-20 w-14 rounded-md object-cover shadow-md"
            />
          ) : (
            <span className="aurora flex h-20 w-14 items-center justify-center rounded-md">
              <Icon className="ink-text h-6 w-6" aria-hidden="true" />
            </span>
          )}
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="outline" className="gap-1 text-[10px]">
                <Icon className="h-3 w-3" aria-hidden="true" />
                {overview.workspace.targetType === "BOOK" ? t("book") : t("article")}
              </Badge>
              {overview.content && (
                <Badge variant={overview.content.status === "PUBLISHED" ? "success" : "secondary"}>
                  {overview.content.status}
                </Badge>
              )}
            </div>
            <h1 className="text-balance text-2xl font-bold tracking-tight">
              {overview.content?.title ?? t("untitledProject")}
            </h1>
            <p className="flex items-center gap-2 text-xs text-muted-foreground">
              <Avatar
                src={overview.owner.avatarUrl}
                name={overview.owner.name ?? overview.owner.username}
                size="xs"
              />
              {t("ownedBy")} {overview.owner.name ?? overview.owner.username}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {caps.has("members.invite") && (
              <Button size="sm" onClick={() => setInviteOpen(true)}>
                <UserPlus className="me-1.5 h-3.5 w-3.5" aria-hidden="true" />
                {t("inviteMember")}
              </Button>
            )}
            {contentHref && (
              <Button asChild size="sm" variant="outline">
                <Link href={contentHref}>
                  <ExternalLink className="me-1.5 h-3.5 w-3.5" aria-hidden="true" />
                  {t("viewContent")}
                </Link>
              </Button>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Tabs */}
      <div role="tablist" aria-label={t("title")} className="flex gap-1 overflow-x-auto border-b">
        {tabs
          .filter((item) => item.visible)
          .map((item) => (
            <button
              key={item.key}
              type="button"
              role="tab"
              aria-selected={tab === item.key}
              onClick={() => setTab(item.key)}
              className={cn(
                "-mb-px shrink-0 border-b-2 px-4 py-2.5 text-sm font-medium transition-colors",
                tab === item.key
                  ? "border-primary text-primary"
                  : "border-transparent text-muted-foreground hover:text-foreground",
              )}
            >
              {item.label}
            </button>
          ))}
      </div>

      {tab === "overview" && (
        <div className="space-y-6">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {stats.map((stat) => {
              const StatIcon = stat.icon;
              return (
                <Card key={stat.key}>
                  <CardContent className="flex items-center gap-3 p-4">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[hsl(var(--teal)/0.12)]">
                      <StatIcon className="teal-text h-5 w-5" aria-hidden="true" />
                    </span>
                    <div>
                      <p className="text-xs uppercase tracking-wider text-muted-foreground">
                        {stat.label}
                      </p>
                      <p className="text-lg font-bold tabular-nums">{formatCompact(stat.value)}</p>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>

          {overview.workspace.targetType === "BOOK" && overview.counts.chapters > 0 && (
            <p className="text-xs tabular-nums text-muted-foreground">
              {t("publishedChapters", {
                published: overview.counts.publishedChapters,
                total: overview.counts.chapters,
              })}
            </p>
          )}

          <section className="space-y-3">
            <h2 className="flex items-center gap-2 text-lg font-semibold tracking-tight">
              <Activity className="amber-text h-4 w-4" aria-hidden="true" />
              {t("recentActivity")}
            </h2>
            <ActivityFeed items={overview.recentActivity} />
          </section>

          <p className="rounded-lg border bg-muted/30 p-4 text-xs leading-6 text-muted-foreground">
            {t("nextMilestoneNote")}
          </p>
        </div>
      )}

      {tab === "members" && <MembersPanel workspaceId={id} overview={overview} />}
      {tab === "content" && <ChaptersPanel workspaceId={id} overview={overview} />}
      {tab === "assignments" && user && (
        <AssignmentsPanel workspaceId={id} overview={overview} viewerId={user.id} />
      )}
      {tab === "branches" && <BranchesPanel workspaceId={id} overview={overview} />}
      {tab === "mergeRequests" && <MergeRequestsPanel workspaceId={id} overview={overview} />}
      {tab === "discussions" && (
        <DiscussionsPanel workspaceId={id} initialThreadId={initialThread} />
      )}
      {tab === "attribution" && (
        <div className="space-y-4">
          <ContributionsPanel workspaceId={id} overview={overview} />
          <CreditsPanel workspaceId={id} overview={overview} />
        </div>
      )}
      {tab === "revenue" && <RevenuePanel workspaceId={id} overview={overview} />}
      {tab === "opportunity" && <OpportunityPanel workspaceId={id} overview={overview} />}
      {tab === "applications" && <ApplicationsInbox workspaceId={id} />}
      {tab === "suggested" && <SuggestedContributors workspaceId={id} />}
      {tab === "readiness" && <ReadinessPanel workspaceId={id} />}
      {tab === "withdrawals" && (
        <WithdrawalsPanel workspaceId={id} overview={overview} initialRequestId={initialRequest} />
      )}
      {tab === "requests" && <RequestsPanel workspaceId={id} />}
      {tab === "activity" && <ActivityPanel workspaceId={id} />}
      {tab === "settings" && <WorkspaceSettingsPanel workspaceId={id} overview={overview} />}

      <InviteDialog workspaceId={id} open={inviteOpen} onOpenChange={setInviteOpen} />
    </div>
  );
}

function RequestsPanel({ workspaceId }: { workspaceId: string }) {
  const t = useTranslations("collaboration");
  const tCommon = useTranslations("common");
  const tRoot = useTranslations();
  const toast = useToast();
  const requests = useJoinRequests(workspaceId, true);
  const review = useReviewJoinRequest(workspaceId);
  const [roles, setRoles] = useState<Record<string, AssignableRole>>({});

  const act = async (requestId: string, action: "APPROVE" | "REJECT") => {
    try {
      await review.mutateAsync({ requestId, action, role: roles[requestId] ?? "WRITER" });
      toast.success(action === "APPROVE" ? t("requestApproved") : t("requestRejected"));
    } catch (error) {
      toast.error(
        tRoot("errors.generic"),
        error instanceof ApiClientError ? error.message : undefined,
      );
    }
  };

  if (requests.isLoading) return <LoadingState />;
  if (requests.isError) return <ErrorState onRetry={() => void requests.refetch()} />;
  const items = requests.data ?? [];
  if (items.length === 0) return <EmptyState icon={UserPlus} title={t("noRequests")} />;

  return (
    <ul className="space-y-2">
      {items.map((request) => (
        <li key={request.id}>
          <Card>
            <CardContent className="flex flex-wrap items-center gap-3 p-4">
              <Avatar
                src={request.user.avatarUrl}
                name={request.user.name ?? request.user.username}
                size="sm"
              />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">
                  {request.user.name ?? request.user.username}
                </p>
                <p className="text-xs text-muted-foreground">@{request.user.username}</p>
                {request.message && (
                  <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">
                    “{request.message}”
                  </p>
                )}
              </div>
              <Select
                value={roles[request.id] ?? "WRITER"}
                onValueChange={(value) =>
                  setRoles((previous) => ({ ...previous, [request.id]: value as AssignableRole }))
                }
              >
                <SelectTrigger aria-label={t("role")} className="h-9 w-[150px]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {ASSIGNABLE_ROLES.map((role) => (
                    <SelectItem key={role} value={role}>
                      {t(`roles.${role}`)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Button
                size="sm"
                onClick={() => void act(request.id, "APPROVE")}
                loading={review.isPending}
              >
                {t("approve")}
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => void act(request.id, "REJECT")}
                disabled={review.isPending}
              >
                {t("reject")}
              </Button>
            </CardContent>
          </Card>
        </li>
      ))}
      <span className="sr-only">{tCommon("actions")}</span>
    </ul>
  );
}

function ActivityPanel({ workspaceId }: { workspaceId: string }) {
  const [page, setPage] = useState(1);
  const activity = useWorkspaceActivity(workspaceId, page, true);
  if (activity.isLoading) return <LoadingState />;
  if (activity.isError) return <ErrorState onRetry={() => void activity.refetch()} />;
  return (
    <div className="space-y-4">
      <ActivityFeed items={activity.data?.items ?? []} />
      {activity.data && activity.data.meta.totalPages > 1 && (
        <Pagination
          page={activity.data.meta.page}
          totalPages={activity.data.meta.totalPages}
          onPageChange={setPage}
        />
      )}
    </div>
  );
}

/** Non-member view — only rendered when public join requests are enabled. */
function PublicJoinView({
  workspaceId,
  overview,
}: {
  workspaceId: string;
  overview: PublicOverview;
}) {
  const t = useTranslations("collaboration");
  const tRoot = useTranslations();
  const toast = useToast();
  const [message, setMessage] = useState("");
  const requestToJoin = useRequestToJoin(workspaceId);

  const submit = async () => {
    try {
      await requestToJoin.mutateAsync(message.trim() || undefined);
      toast.success(t("requestSent"));
    } catch (error) {
      toast.error(
        tRoot("errors.generic"),
        error instanceof ApiClientError ? error.message : undefined,
      );
    }
  };

  return (
    <div className="mx-auto max-w-lg space-y-5 py-10">
      <Card className="ink-card grain">
        <CardContent className="space-y-4 p-8 text-center">
          <span className="aurora mx-auto flex h-16 w-16 items-center justify-center rounded-2xl">
            <Users className="ink-text h-7 w-7" aria-hidden="true" />
          </span>
          <h1 className="text-balance text-2xl font-bold tracking-tight">
            {overview.content?.title ?? t("untitledProject")}
          </h1>
          <p className="text-sm text-muted-foreground">
            {t("publicJoinDesc", { count: overview.memberCount })}
          </p>
          {overview.hasPendingRequest ? (
            <Badge variant="secondary" className="gap-1.5">
              <Send className="h-3 w-3" aria-hidden="true" />
              {t("requestPending")}
            </Badge>
          ) : (
            <div className="space-y-3 text-start">
              <Textarea
                label={t("message")}
                hint={t("optional")}
                rows={3}
                value={message}
                onChange={(event) => setMessage(event.target.value)}
              />
              <Button
                className="w-full"
                onClick={() => void submit()}
                loading={requestToJoin.isPending}
              >
                <Send className="me-1.5 h-4 w-4" aria-hidden="true" />
                {t("requestToJoin")}
              </Button>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
