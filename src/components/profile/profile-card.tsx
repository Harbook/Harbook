"use client";

import { useLocale, useTranslations } from "next-intl";
import { BookOpen, FileText, Heart, MessageSquare, Users } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { Avatar } from "@/components/ui/avatar";
import { Card, CardContent } from "@/components/ui/card";
import { FollowButton } from "@/components/social/follow-button";
import { formatCompact } from "@/lib/format";

/**
 * Structural shape so the card works both with a full PublicProfile and with
 * the lighter author-directory payload. Extra counters are optional.
 */
export interface ProfileCardData {
  id: string;
  username: string;
  name: string | null;
  avatarUrl: string | null;
  bio: string | null;
  isFollowing?: boolean;
  stats: {
    articles: number;
    books: number;
    followers: number;
    posts?: number;
    likes?: number;
  };
}

export interface ProfileCardProps {
  profile: ProfileCardData;
  showFollow?: boolean;
  compact?: boolean;
}

/**
 * Compact profile card used in author lists, mention suggestions and
 * "who to follow" sidebars. Every counter links to its own landing page.
 */
export function ProfileCard({ profile, showFollow = true, compact = false }: ProfileCardProps) {
  const t = useTranslations("profile");
  const tCommon = useTranslations("common");
  const locale = useLocale();

  const profilePath = `/authors/${profile.username}`;
  const displayName = profile.name ?? profile.username;

  const counters = [
    {
      key: "followers",
      icon: Users,
      value: profile.stats.followers,
      label: tCommon("followers"),
      href: `${profilePath}/followers`,
    },
    {
      key: "articles",
      icon: FileText,
      value: profile.stats.articles,
      label: tCommon("articles"),
      href: profilePath,
    },
    {
      key: "books",
      icon: BookOpen,
      value: profile.stats.books,
      label: tCommon("books"),
      href: `${profilePath}?tab=books`,
    },
    ...(profile.stats.posts === undefined
      ? []
      : [
          {
            key: "posts",
            icon: MessageSquare,
            value: profile.stats.posts,
            label: t("posts"),
            href: `${profilePath}?tab=posts`,
          },
        ]),
  ];

  return (
    <Card className="ink-card-hover h-full">
      <CardContent className={compact ? "p-4" : "p-5"}>
        <div className="flex items-start gap-3">
          <Link href={profilePath} className="shrink-0">
            <Avatar src={profile.avatarUrl} name={displayName} size={compact ? "md" : "lg"} />
          </Link>

          <div className="min-w-0 flex-1 space-y-1">
            <Link
              href={profilePath}
              className="block truncate font-semibold hover:text-primary"
            >
              {displayName}
            </Link>
            <p className="truncate text-xs text-muted-foreground">@{profile.username}</p>

            {!compact && profile.bio && (
              <p className="line-clamp-2 text-xs leading-5 text-muted-foreground">{profile.bio}</p>
            )}

            <div className="flex flex-wrap gap-x-3 gap-y-1 pt-1 text-[11px]">
              {counters.map((counter) => {
                const Icon = counter.icon;
                return (
                  <Link
                    key={counter.key}
                    href={counter.href}
                    className="inline-flex items-center gap-1 text-muted-foreground hover:text-primary"
                  >
                    <Icon className="h-3 w-3" aria-hidden="true" />
                    <span className="font-semibold tabular-nums">
                      {formatCompact(counter.value, locale)}
                    </span>
                    <span>{counter.label}</span>
                  </Link>
                );
              })}

              {!compact && profile.stats.likes !== undefined && (
                <span className="inline-flex items-center gap-1 text-muted-foreground">
                  <Heart className="h-3 w-3" aria-hidden="true" />
                  <span className="font-semibold tabular-nums">
                    {formatCompact(profile.stats.likes, locale)}
                  </span>
                  <span>{t("totalLikes")}</span>
                </span>
              )}
            </div>
          </div>

          {showFollow && (
            <FollowButton
              userId={profile.id}
              initialFollowing={profile.isFollowing}
              size="sm"
              variant="outline"
              showIcon={false}
            />
          )}
        </div>
      </CardContent>
    </Card>
  );
}