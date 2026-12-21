"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { ExternalLink, UserPlus, Users } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { ApiClientError } from "@/lib/api-client";
import { useToast } from "@/hooks/use-toast";
import { formatDate } from "@/lib/format";
import { EmptyState } from "@/components/shared/empty-state";
import { LoadingState } from "@/components/shared/loading-state";
import { ErrorState } from "@/components/shared/error-state";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useInviteMember } from "@/hooks/use-collaboration";
import {
  useInvalidateSuggestions,
  useSuggestedContributors,
  type SuggestedContributor,
} from "@/hooks/use-collaboration-discovery";
import type { AssignableRole } from "@/config/collaboration";

export interface SuggestedContributorsProps {
  workspaceId: string;
}

export function SuggestedContributors({ workspaceId }: SuggestedContributorsProps) {
  const t = useTranslations("collaboration.discovery");
  const tRoot = useTranslations();
  const locale = useLocale();
  const toast = useToast();

  const suggestions = useSuggestedContributors(workspaceId);
  const invite = useInviteMember(workspaceId);
  const invalidate = useInvalidateSuggestions(workspaceId);
  const [invitedIds, setInvitedIds] = useState<string[]>([]);

  const onError = (error: unknown) =>
    toast.error(
      tRoot("errors.generic"),
      error instanceof ApiClientError ? error.message : undefined,
    );

  const sendInvite = async (person: SuggestedContributor) => {
    const role = (person.preferredRoles[0] ?? "WRITER") as AssignableRole;
    try {
      await invite.mutateAsync({ username: person.username, role });
      setInvitedIds((previous) => [...previous, person.id]);
      toast.success(t("invited"));
      invalidate();
    } catch (error) {
      onError(error);
    }
  };

  if (suggestions.isLoading) return <LoadingState />;
  if (suggestions.isError) return <ErrorState onRetry={() => void suggestions.refetch()} />;

  const contributors = suggestions.data?.contributors ?? [];

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-semibold tracking-tight">{t("suggestedTitle")}</h2>
        <p className="text-xs leading-6 text-muted-foreground">{t("suggestedHint")}</p>
      </div>

      {!suggestions.data?.needsDeclared ? (
        <EmptyState icon={Users} title={t("declareNeeds")} description={t("declareNeedsDesc")} />
      ) : contributors.length === 0 ? (
        <EmptyState icon={Users} title={t("noSuggestions")} description={t("noSuggestionsDesc")} />
      ) : (
        <ul className="grid gap-3 lg:grid-cols-2">
          {contributors.map((person) => (
            <li key={person.id}>
              <Card className="h-full">
                <CardContent className="space-y-3 p-4">
                  <div className="flex items-start gap-3">
                    <Avatar
                      src={person.avatarUrl}
                      name={person.name ?? person.username}
                      size="md"
                    />
                    <div className="min-w-0 flex-1">
                      <Link
                        href={`/authors/${person.username}`}
                        className="block truncate text-sm font-semibold hover:text-primary"
                      >
                        {person.name ?? person.username}
                      </Link>
                      <p className="truncate text-[11px] text-muted-foreground">
                        @{person.username} ·{" "}
                        {t("memberSince", { date: formatDate(person.memberSince, locale) })}
                      </p>
                      <p className="text-[11px] tabular-nums text-muted-foreground">
                        {person.portfolio.articles} {t("articles")} · {person.portfolio.books}{" "}
                        {t("books")}
                      </p>
                    </div>
                  </div>

                  {person.bio && (
                    <p className="line-clamp-2 text-xs leading-6 text-muted-foreground">
                      {person.bio}
                    </p>
                  )}

                  <div className="flex flex-wrap gap-1">
                    {person.matchReasons.map((reason) => (
                      <Badge key={reason} variant="success" className="text-[10px]">
                        {t(`matchReason.${reason}`)}
                      </Badge>
                    ))}
                    {person.skills.slice(0, 5).map((skill) => (
                      <Badge key={skill} variant="outline" className="text-[10px]">
                        #{skill}
                      </Badge>
                    ))}
                  </div>

                  <div className="flex flex-wrap gap-2 border-t pt-3">
                    <Button asChild size="sm" variant="outline">
                      <Link href={`/authors/${person.username}`}>
                        <ExternalLink className="me-1.5 h-3.5 w-3.5" aria-hidden="true" />
                        {t("viewProfile")}
                      </Link>
                    </Button>
                    <Button
                      size="sm"
                      onClick={() => void sendInvite(person)}
                      loading={invite.isPending && invite.variables?.username === person.username}
                      disabled={invitedIds.includes(person.id)}
                    >
                      <UserPlus className="me-1.5 h-3.5 w-3.5" aria-hidden="true" />
                      {invitedIds.includes(person.id) ? t("invitedBadge") : t("invite")}
                    </Button>
                  </div>
                </CardContent>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
