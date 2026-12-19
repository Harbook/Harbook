"use client";

import { useEffect, useRef, useState } from "react";
import { useParams } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import {
  BookOpen,
  CalendarClock,
  ChevronLeft,
  FileText,
  Layers,
  Rocket,
  Sparkles,
  Users,
} from "lucide-react";
import { Link, usePathname } from "@/i18n/navigation";
import { useAuth } from "@/hooks/use-auth";
import { formatDate } from "@/lib/format";
import { LoadingState } from "@/components/shared/loading-state";
import { ErrorState } from "@/components/shared/error-state";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { APPLICATION_TERMINAL_STATUSES } from "@/config/collaboration";
import { useMyApplications } from "@/hooks/use-collaboration-applications";
import {
  useOpportunityDetail,
  useOpportunityInteraction,
} from "@/hooks/use-collaboration-opportunities";
import { ApplicationComposer } from "@/components/collaboration/application-composer";

export default function OpportunityDetailPage() {
  const { id } = useParams<{ id: string }>();
  const tOpp = useTranslations("collaboration.opportunities");
  const tApps = useTranslations("collaboration.applications");
  const tCommon = useTranslations("common");
  const locale = useLocale();
  const pathname = usePathname();
  const { user } = useAuth();

  const detail = useOpportunityDetail(id);
  const interaction = useOpportunityInteraction();
  const myApplications = useMyApplications();
  const [applying, setApplying] = useState(false);

  // Record one impression per opportunity per session (analytics, PRD §16).
  const viewedRef = useRef<string | null>(null);
  useEffect(() => {
    if (!user || !detail.data) return;
    if (viewedRef.current === id) return;
    viewedRef.current = id;
    interaction.mutate({ id, kind: "VIEWED" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, detail.data, id]);

  if (detail.isLoading) return <LoadingState />;
  if (detail.isError || !detail.data) return <ErrorState onRetry={() => void detail.refetch()} />;

  const data = detail.data;
  const Icon = data.targetType === "BOOK" ? BookOpen : FileText;
  const projectHref = data.project
    ? data.targetType === "BOOK"
      ? `/books/${data.project.slug}`
      : `/articles/${data.project.slug}`
    : null;

  // An existing live application supersedes the apply CTA.
  const existingApplication = (myApplications.data?.items ?? []).find(
    (row) => row.opportunity.id === data.id && !APPLICATION_TERMINAL_STATUSES.includes(row.status),
  );

  const isInsider = data.viewer.isOwner || data.viewer.isMember;
  const canApply =
    Boolean(user) &&
    !isInsider &&
    !existingApplication &&
    data.status === "OPEN" &&
    data.acceptingApplications &&
    data.openSlots > 0;

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-10 sm:px-6">
      <Link
        href="/opportunities"
        className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ChevronLeft className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
        {tOpp("browseTitle")}
      </Link>

      {/* ── Hero ── */}
      <Card className="ink-card grain overflow-hidden">
        <div className="h-1.5 bg-gradient-to-r from-[hsl(var(--teal))] via-[hsl(var(--ink))] to-[hsl(var(--amber))]" />
        <CardContent className="space-y-5 p-6 sm:p-8">
          <Badge className="gap-1 bg-[hsl(var(--teal))] text-[10px] text-white">
            <Sparkles className="h-3 w-3" aria-hidden="true" />
            {tOpp("openBadge")}
          </Badge>

          <div className="flex flex-col gap-5 sm:flex-row">
            {data.project?.coverImageUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={data.project.coverImageUrl}
                alt=""
                className="w-30 h-44 shrink-0 rounded-xl object-cover shadow-lg"
              />
            ) : (
              <span className="aurora w-30 flex h-44 shrink-0 items-center justify-center rounded-xl">
                <Icon className="ink-text h-8 w-8" aria-hidden="true" />
              </span>
            )}
            <div className="min-w-0 flex-1 space-y-3">
              <h1 className="text-balance text-3xl font-bold tracking-tight">{data.title}</h1>
              <p className="text-pretty leading-8 text-muted-foreground">{data.summary}</p>
              <Link
                href={`/authors/${data.owner.username}`}
                className="inline-flex items-center gap-2"
              >
                <Avatar
                  src={data.owner.avatarUrl}
                  name={data.owner.name ?? data.owner.username}
                  size="sm"
                />
                <span className="text-sm font-medium">
                  {data.owner.name ?? data.owner.username}
                </span>
              </Link>

              <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-t pt-3 text-xs text-muted-foreground">
                <span className="inline-flex items-center gap-1 tabular-nums">
                  <Users className="h-3.5 w-3.5" aria-hidden="true" />
                  {tOpp("contributors", { count: data.memberCount })}
                </span>
                <span className="teal-text inline-flex items-center gap-1 tabular-nums">
                  <Layers className="h-3.5 w-3.5" aria-hidden="true" />
                  {tOpp("openSlots", { count: data.openSlots })}
                </span>
                {data.deadline && (
                  <span className="inline-flex items-center gap-1">
                    <CalendarClock className="h-3.5 w-3.5" aria-hidden="true" />
                    {formatDate(data.deadline, locale)}
                  </span>
                )}
                {projectHref && (
                  <Link
                    href={projectHref}
                    className="ms-auto font-medium text-primary hover:underline"
                  >
                    {tCommon("preview")}
                  </Link>
                )}
              </div>
            </div>
          </div>

          {data.description && (
            <p className="whitespace-pre-wrap border-t pt-4 text-sm leading-8">
              {data.description}
            </p>
          )}
        </CardContent>
      </Card>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="min-w-0 space-y-5">
          {/* ── Open roles ── */}
          <Card>
            <CardContent className="space-y-3 p-6">
              <h2 className="text-sm font-semibold">{tOpp("openRoles")}</h2>
              <ul className="grid gap-2">
                {data.roles.map((role) => (
                  <li key={role.id} className="space-y-1 rounded-xl border p-4">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold">{role.title}</span>
                      <Badge variant="outline" className="text-[10px]">
                        {tOpp(`granted.${role.grantedRole}`)}
                      </Badge>
                      {role.chapter && (
                        <Badge variant="secondary" className="text-[10px]">
                          {role.chapter.title}
                        </Badge>
                      )}
                      <span className="ms-auto text-[11px] tabular-nums text-muted-foreground">
                        {tOpp("slotsLeft", { count: role.slotsLeft })}
                      </span>
                    </div>
                    {role.description && (
                      <p className="text-xs leading-6 text-muted-foreground">{role.description}</p>
                    )}
                    {role.expectedContribution && (
                      <p className="text-xs leading-6">
                        <span className="font-medium">{tOpp("expectedContribution")}: </span>
                        {role.expectedContribution}
                      </p>
                    )}
                    {role.skills.length > 0 && (
                      <div className="flex flex-wrap gap-1 pt-1">
                        {role.skills.map((skill) => (
                          <Badge key={skill} variant="outline" className="text-[10px]">
                            #{skill}
                          </Badge>
                        ))}
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>

          {data.instructions && (
            <Card>
              <CardContent className="space-y-2 p-6">
                <h2 className="text-sm font-semibold">{tOpp("fieldInstructions")}</h2>
                <p className="whitespace-pre-wrap text-sm leading-7 text-muted-foreground">
                  {data.instructions}
                </p>
              </CardContent>
            </Card>
          )}

          {/* ── The application wizard ── */}
          {applying && user && canApply && <ApplicationComposer opportunity={data} />}
        </div>

        {/* ── Sticky action panel ── */}
        <aside className="space-y-4 lg:sticky lg:top-24 lg:self-start">
          <Card className="border-[hsl(var(--teal)/0.4)]">
            <CardContent className="space-y-3 p-5">
              <h2 className="text-sm font-semibold">{tApps("applyTitle")}</h2>
              <p className="text-xs leading-6 text-muted-foreground">{tApps("applyHint")}</p>

              {!user ? (
                <Button asChild className="w-full">
                  <Link href={`/login?next=${encodeURIComponent(pathname)}`}>
                    {tCommon("login")}
                  </Link>
                </Button>
              ) : isInsider ? (
                <Button asChild variant="outline" className="w-full">
                  <Link href={`/collaboration/${data.workspaceId}`}>{tOpp("openWorkspace")}</Link>
                </Button>
              ) : existingApplication ? (
                <div className="space-y-2">
                  <Badge variant="secondary">{tApps("alreadyApplied")}</Badge>
                  <Button asChild variant="outline" size="sm" className="w-full">
                    <Link href={`/collaboration/applications/${existingApplication.id}`}>
                      {tApps("viewApplication")}
                    </Link>
                  </Button>
                </div>
              ) : canApply ? (
                <>
                  <Button className="w-full" onClick={() => setApplying((value) => !value)}>
                    <Rocket className="me-1.5 h-4 w-4" aria-hidden="true" />
                    {applying ? tCommon("cancel") : tApps("startApplication")}
                  </Button>
                  <Button asChild variant="ghost" size="sm" className="w-full">
                    <Link href="/collaboration/applications">{tApps("myTitle")}</Link>
                  </Button>
                </>
              ) : (
                <p className="text-xs text-muted-foreground">{tOpp("applicationsClosed")}</p>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardContent className="space-y-2 p-5">
              <h2 className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">
                {tOpp("contributors", { count: data.memberCount })}
              </h2>
              <div className="flex flex-wrap gap-2">
                {data.contributors.map((person) => (
                  <Link key={person.id} href={`/authors/${person.username}`}>
                    <Avatar
                      src={person.avatarUrl}
                      name={person.name ?? person.username}
                      size="sm"
                    />
                  </Link>
                ))}
              </div>
            </CardContent>
          </Card>
        </aside>
      </div>
    </div>
  );
}
