"use client";

import { useState } from "react";
import { useParams } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { BookOpen, CalendarClock, FileText, Sparkles, Users } from "lucide-react";
import { Link, usePathname } from "@/i18n/navigation";
import { ApiClientError } from "@/lib/api-client";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/use-auth";
import { formatDate } from "@/lib/format";
import { LoadingState } from "@/components/shared/loading-state";
import { ErrorState } from "@/components/shared/error-state";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { useRequestToJoin } from "@/hooks/use-collaboration";
import {
  useOpportunityDetail,
  useOpportunityInteraction,
} from "@/hooks/use-collaboration-opportunities";

export default function OpportunityDetailPage() {
  const { id } = useParams<{ id: string }>();
  const t = useTranslations("collaboration.opportunities");
  const tCommon = useTranslations("common");
  const tRoot = useTranslations();
  const locale = useLocale();
  const toast = useToast();
  const pathname = usePathname();
  const { user } = useAuth();

  const detail = useOpportunityDetail(id);
  const interaction = useOpportunityInteraction();
  const [message, setMessage] = useState("");
  const [requested, setRequested] = useState(false);

  const data = detail.data;
  const join = useRequestToJoin(data?.workspaceId ?? "");

  const onError = (error: unknown) =>
    toast.error(
      tRoot("errors.generic"),
      error instanceof ApiClientError ? error.message : undefined,
    );

  const submit = async () => {
    try {
      await join.mutateAsync(message.trim() || undefined);
      setRequested(true);
      toast.success(t("requestSent"));
      interaction.mutate({ id, kind: "VIEWED" });
    } catch (error) {
      onError(error);
    }
  };

  if (detail.isLoading) return <LoadingState />;
  if (detail.isError || !data) return <ErrorState onRetry={() => void detail.refetch()} />;

  const Icon = data.targetType === "BOOK" ? BookOpen : FileText;

  return (
    <div className="mx-auto max-w-3xl space-y-6 px-4 py-12 sm:px-6">
      <Card className="ink-card grain overflow-hidden">
        <div className="h-1.5 bg-gradient-to-r from-[hsl(var(--teal))] via-[hsl(var(--ink))] to-[hsl(var(--amber))]" />
        <CardContent className="space-y-4 p-6">
          <Badge className="gap-1 bg-[hsl(var(--teal))] text-[10px] text-white">
            <Sparkles className="h-3 w-3" aria-hidden="true" />
            {t("openBadge")}
          </Badge>
          <div className="flex gap-4">
            {data.project?.coverImageUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={data.project.coverImageUrl}
                alt=""
                className="w-22 h-32 rounded-lg object-cover shadow-md"
              />
            ) : (
              <span className="aurora flex h-32 w-20 items-center justify-center rounded-lg">
                <Icon className="ink-text h-7 w-7" aria-hidden="true" />
              </span>
            )}
            <div className="min-w-0 flex-1 space-y-2">
              <h1 className="text-balance text-2xl font-bold tracking-tight">{data.title}</h1>
              <p className="text-sm leading-7 text-muted-foreground">{data.summary}</p>
              <Link
                href={`/authors/${data.owner.username}`}
                className="inline-flex items-center gap-2"
              >
                <Avatar
                  src={data.owner.avatarUrl}
                  name={data.owner.name ?? data.owner.username}
                  size="sm"
                />
                <span className="text-xs font-medium">
                  {data.owner.name ?? data.owner.username}
                </span>
              </Link>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-t pt-3 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1 tabular-nums">
              <Users className="h-3.5 w-3.5" aria-hidden="true" />
              {t("contributors", { count: data.memberCount })}
            </span>
            <span className="teal-text tabular-nums">
              {t("openSlots", { count: data.openSlots })}
            </span>
            {data.deadline && (
              <span className="inline-flex items-center gap-1">
                <CalendarClock className="h-3.5 w-3.5" aria-hidden="true" />
                {formatDate(data.deadline, locale)}
              </span>
            )}
          </div>
        </CardContent>
      </Card>

      {data.description && (
        <Card>
          <CardContent className="p-6">
            <p className="whitespace-pre-wrap text-sm leading-8">{data.description}</p>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardContent className="space-y-3 p-6">
          <h2 className="text-sm font-semibold">{t("openRoles")}</h2>
          <ul className="space-y-2">
            {data.roles.map((role) => (
              <li key={role.id} className="space-y-1 rounded-lg border p-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-medium">{role.title}</span>
                  <Badge variant="outline" className="text-[10px]">
                    {t(`granted.${role.grantedRole}`)}
                  </Badge>
                  {role.chapter && (
                    <Badge variant="secondary" className="text-[10px]">
                      {role.chapter.title}
                    </Badge>
                  )}
                  <span className="ms-auto text-[11px] tabular-nums text-muted-foreground">
                    {t("slotsLeft", { count: role.slotsLeft })}
                  </span>
                </div>
                {role.description && (
                  <p className="text-xs leading-6 text-muted-foreground">{role.description}</p>
                )}
                {role.expectedContribution && (
                  <p className="text-xs leading-6">
                    <span className="font-medium">{t("expectedContribution")}: </span>
                    {role.expectedContribution}
                  </p>
                )}
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>

      {data.instructions && (
        <Card>
          <CardContent className="p-6">
            <h2 className="mb-2 text-sm font-semibold">{t("fieldInstructions")}</h2>
            <p className="whitespace-pre-wrap text-sm leading-7 text-muted-foreground">
              {data.instructions}
            </p>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardContent className="space-y-3 p-6">
          <h2 className="text-sm font-semibold">{t("applyTitle")}</h2>
          <p className="text-xs leading-6 text-muted-foreground">{t("applyHint")}</p>

          {!user ? (
            <Button asChild>
              <Link href={`/login?next=${encodeURIComponent(pathname)}`}>{tCommon("login")}</Link>
            </Button>
          ) : data.viewer.isOwner || data.viewer.isMember ? (
            <Button asChild variant="outline">
              <Link href={`/collaboration/${data.workspaceId}`}>{t("openWorkspace")}</Link>
            </Button>
          ) : requested || data.viewer.hasPendingRequest ? (
            <Badge variant="secondary">{t("requestPending")}</Badge>
          ) : data.viewer.canRequest ? (
            <>
              <Textarea
                label={t("applyMessage")}
                rows={4}
                value={message}
                onChange={(event) => setMessage(event.target.value)}
              />
              <Button onClick={() => void submit()} loading={join.isPending}>
                {t("requestCollaborate")}
              </Button>
            </>
          ) : (
            <p className="text-xs text-muted-foreground">{t("applicationsClosed")}</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
