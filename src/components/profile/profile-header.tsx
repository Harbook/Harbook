"use client";

import { useLocale, useTranslations } from "next-intl";
import { Calendar, PencilLine } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { Button } from "@/components/ui/button";
import { FollowButton } from "@/components/social/follow-button";
import { ShareMenu } from "@/components/shared/share-menu";
import { formatCompact, formatDate } from "@/lib/format";
import type { PublicProfile } from "@/types/user.types";
import { ProfileStoryRing } from "@/components/stories/profile-story-ring";

export interface ProfileHeaderProps {
  profile: PublicProfile;
  isOwner?: boolean;
}

/**
 * Shared profile header for the public author page and the dashboard profile.
 * Every counter links to its own landing page.
 */
export function ProfileHeader({ profile, isOwner = false }: ProfileHeaderProps) {
  const t = useTranslations("profile");
  const tCommon = useTranslations("common");
  const locale = useLocale();

  const displayName = profile.name ?? profile.username;
  const profilePath = `/authors/${profile.username}`;

  return (
    <section className="ink-card grain overflow-hidden">
      {profile.coverUrl ? (
        <div className="relative h-40 w-full sm:h-52">
          {/* CHANGE (seo): the banner is user-chosen content, not decoration —
              a descriptive alt lets it surface in image search and be announced
              meaningfully by screen readers instead of as an unlabelled image. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={profile.coverUrl}
            alt={t("coverAlt", {
              defaultValue: "{name} — profile cover",
              name: displayName,
            })}
            className="h-full w-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[hsl(var(--scrim)/0.55)] to-transparent" />
        </div>
      ) : (
        <div className="aurora h-28 w-full sm:h-36" aria-hidden="true" />
      )}

      <div className="relative space-y-4 p-5 sm:p-7">
        <div className="-mt-16 flex flex-col items-start gap-4 sm:-mt-20 sm:flex-row sm:items-end sm:justify-between">
          <div className="flex items-end gap-4">
            <ProfileStoryRing
              username={profile.username}
              avatarUrl={profile.avatarUrl}
              name={displayName}
              size="xl"
              className="ring-4 ring-card"
            />
            <div className="min-w-0 pb-1">
              <h1 className="text-balance text-2xl font-bold tracking-tight sm:text-3xl">
                {displayName}
              </h1>
              <p className="truncate text-sm text-muted-foreground">@{profile.username}</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isOwner ? (
              <Button asChild size="sm">
                <Link href="/profile/edit">
                  <PencilLine className="me-1.5 h-4 w-4" aria-hidden="true" />
                  {tCommon("edit")}
                </Link>
              </Button>
            ) : (
              <FollowButton
                userId={profile.id}
                initialFollowing={profile.isFollowing}
                size="md"
              />
            )}
            <ShareMenu
              title={displayName}
              path={profilePath}
              size="sm"
              variant="outline"
              iconOnly
            />
          </div>
        </div>

        {profile.bio && (
          <p className="max-w-2xl text-pretty text-sm leading-7 text-muted-foreground">
            {profile.bio}
          </p>
        )}

        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-t pt-4 text-xs">
          <Link
            href={`${profilePath}/followers`}
            className="inline-flex items-center gap-1 hover:text-primary"
          >
            <span className="font-semibold tabular-nums">
              {formatCompact(profile.stats.followers, locale)}
            </span>
            <span className="text-muted-foreground">{tCommon("followers")}</span>
          </Link>
          <Link
            href={`${profilePath}/following`}
            className="inline-flex items-center gap-1 hover:text-primary"
          >
            <span className="font-semibold tabular-nums">
              {formatCompact(profile.stats.following, locale)}
            </span>
            <span className="text-muted-foreground">{tCommon("following")}</span>
          </Link>
          <span className="inline-flex items-center gap-1 text-muted-foreground">
            <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
            {t("memberSince", { date: formatDate(profile.memberSince, locale) })}
          </span>
        </div>
      </div>
    </section>
  );
}