"use client";

import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { Avatar, Badge, Card, CardContent } from "@/components/ui";
import { FollowButton } from "@/components/social";
import { formatCompact } from "@/lib/format";
import type { PublicProfile } from "@/types/user.types";

export interface ProfileCardProps {
  profile: PublicProfile;
  showFollow?: boolean;
  compact?: boolean;
}

/**
 * Compact profile card used in author lists, mention suggestions, and
 * "who to follow" sidebars.
 */
export function ProfileCard({ profile, showFollow = true, compact = false }: ProfileCardProps) {
  const t = useTranslations("profile");
  const tCommon = useTranslations("common");
  const locale = useLocale();

  return (
    <Card className="ink-card-hover h-full">
      <CardContent className={compact ? "p-4" : "p-5"}>
        <div className="flex items-start gap-3">
          <Link href={`/authors/${profile.username}`}>
            <Avatar
              src={profile.avatarUrl}
              name={profile.name ?? profile.username}
              size={compact ? "md" : "lg"}
            />
          </Link>
          <div className="min-w-0 flex-1 space-y-1">
            <Link
              href={`/authors/${profile.username}`}
              className="block truncate font-semibold hover:text-primary"
            >
              {profile.name ?? profile.username}
            </Link>
            <p className="truncate text-xs text-muted-foreground">@{profile.username}</p>

            {!compact && profile.bio && (
              <p className="line-clamp-2 text-xs leading-5 text-muted-foreground">
                {profile.bio}
              </p>
            )}

            <div className="flex flex-wrap gap-2 pt-1 text-[11px] text-muted-foreground">
              <span className="tabular-nums">
                {formatCompact(profile.stats.followers, locale)} {tCommon("followers")}
              </span>
              <span className="tabular-nums">
                {profile.stats.articles} {tCommon("articles")}
              </span>
              <span className="tabular-nums">
                {profile.stats.books} {tCommon("books")}
              </span>
            </div>
          </div>

          {showFollow && !profile.isFollowing && (
            <FollowButton userId={profile.id} size="sm" variant="outline" />
          )}
        </div>
      </CardContent>
    </Card>
  );
}