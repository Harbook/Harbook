"use client";

import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { usePublicCredits } from "@/hooks/use-collaboration-attribution";

export interface ContributorCreditsProps {
  targetType: "BOOK" | "ARTICLE";
  targetId: string | null;
}

/** Renders nothing when the work has no collaborative credits. */
export function ContributorCredits({ targetType, targetId }: ContributorCreditsProps) {
  const t = useTranslations("collaboration.credits");
  const credits = usePublicCredits(targetType, targetId);
  const items = credits.data ?? [];
  if (items.length === 0) return null;

  return (
    <section className="space-y-3 rounded-2xl border p-6">
      <h2 className="text-sm font-semibold uppercase tracking-widest text-muted-foreground">
        {t("publicTitle")}
      </h2>
      <ul className="grid gap-3 sm:grid-cols-2">
        {items.map((credit) => (
          <li key={credit.id} className="flex items-center gap-3">
            <Avatar src={credit.avatarUrl} name={credit.displayName} size="sm" />
            <div className="min-w-0 flex-1">
              {credit.username ? (
                <Link
                  href={`/authors/${credit.username}`}
                  className="block truncate text-sm font-medium hover:text-primary"
                >
                  {credit.displayName}
                </Link>
              ) : (
                <p className="truncate text-sm font-medium">{credit.displayName}</p>
              )}
              <p className="truncate text-[11px] text-muted-foreground">
                {t(`kind.${credit.kind}`)}
                {credit.chapterTitle && ` · ${credit.chapterTitle}`}
              </p>
            </div>
            <Badge variant="outline" className="text-[10px]">
              {t(`kind.${credit.kind}`)}
            </Badge>
          </li>
        ))}
      </ul>
    </section>
  );
}
