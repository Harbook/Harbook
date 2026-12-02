"use client";

import { useLocale, useTranslations } from "next-intl";
import { Calendar, MapPin, Link as LinkIcon } from "lucide-react";
import { Avatar, Badge } from "@/components/ui";
import { FollowButton } from "@/components/social";
import { formatDate } from "@/lib/format";
import type { PublicProfile } from "@/types/user.types";

export interface ProfileHeaderProps {
  profile: PublicProfile;
  isOwner?: boolean;
  onEdit?(): void;
}

export function ProfileHeader({ profile, isOwner = false, onEdit }: ProfileHeaderProps) {
  const t = useTranslations("profile");
  const tCommon = useTranslations("common");
  const locale = useLocale();

  return (
    <div className="space-y-4">
      {/* Cover */}
      {profile.coverUrl && (
        <div className="relative h-48 w-full overflow-hidden rounded-xl bg-muted">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={profile.coverUrl}
            alt=""
            className="h-full w-full object-cover"
          />
        </div>
      )}

      {/* Profile info */}
      <div className="relative -mt-16 px-4 sm:px-6">
        <div className="flex flex-col items-start gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="flex items-end gap-4">
            <Avatar
              src={profile.avatarUrl}
              name={profile.name ?? profile.username}
              size="xl"
              className="ring-4 ring-background"
            />
            <div className="pb-2">
              <h1 className="text-2xl font-bold tracking-tight">
                {profile.name ?? profile.username}
              </h1>
              <p className="text-sm text-muted-foreground">@{profile.username}</p>
            </div>
          </div>

          <div className="flex gap-2">
            {isOwner ? (
              onEdit && (
                <Badge
                  variant="outline"
                  className="cursor-pointer hover:bg-accent"
                  onClick={onEdit}
                >
                  {tCommon("edit")}
                </Badge>
              )
            ) : (
              <FollowButton userId={profile.id} initialFollowing={profile.isFollowing} />
            )}
          </div>
        </div>

        {/* Bio */}
        {profile.bio && (
          <p className="mt-4 max-w-2xl text-pretty leading-7 text-muted-foreground">
            {profile.bio}
          </p>
        )}

        {/* Meta */}
        <div className="mt-4 flex flex-wrap items-center gap-4 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1">
            <Calendar className="h-3 w-3" aria-hidden="true" />
            {t("memberSince", { date: formatDate(profile.memberSince, locale) })}
          </span>
        </div>
      </div>
    </div>
  );
}