import { Users } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { Card, CardContent } from "@/components/ui/card";
import { Avatar } from "@/components/ui/avatar";
import { FollowButton } from "@/components/social/follow-button";
import { EmptyState } from "@/components/shared/empty-state";
import { formatCompact } from "@/lib/format";
import { truncate } from "@/lib/utils";
import type { FollowCard } from "@/server/social/follow.service";

export interface FollowListProps {
  items: FollowCard[];
  total: number;
  page: number;
  totalPages: number;
  /** Current route, used to build pagination links. */
  basePath: string;
  locale: string;
  emptyTitle: string;
  emptyDescription: string;
  previousLabel: string;
  nextLabel: string;
}

/** Shared list for the followers and following landing pages. */
export function FollowList({
  items,
  total,
  page,
  totalPages,
  basePath,
  locale,
  emptyTitle,
  emptyDescription,
  previousLabel,
  nextLabel,
}: FollowListProps) {
  const hrefFor = (nextPage: number) => (nextPage > 1 ? `${basePath}?page=${nextPage}` : basePath);

  if (items.length === 0) {
    return <EmptyState icon={Users} title={emptyTitle} description={emptyDescription} />;
  }

  return (
    <div className="space-y-4">
      <p className="text-xs text-muted-foreground tabular-nums">
        {formatCompact(total, locale)}
      </p>

      <ul className="space-y-3">
        {items.map((person) => (
          <li key={person.id}>
            <Card className="ink-card-hover">
              <CardContent className="flex items-center gap-3 p-4">
                <Link href={`/authors/${person.username}`} className="shrink-0">
                  <Avatar
                    src={person.avatarUrl}
                    name={person.name ?? person.username}
                    size="md"
                  />
                </Link>
                <div className="min-w-0 flex-1">
                  <Link
                    href={`/authors/${person.username}`}
                    className="block truncate font-medium hover:text-primary"
                  >
                    {person.name ?? person.username}
                  </Link>
                  <p className="truncate text-xs text-muted-foreground">@{person.username}</p>
                  {person.bio && (
                    <p className="mt-1 line-clamp-1 text-xs text-muted-foreground">
                      {truncate(person.bio, 90)}
                    </p>
                  )}
                </div>
                <FollowButton userId={person.userId} size="sm" variant="outline" />
              </CardContent>
            </Card>
          </li>
        ))}
      </ul>

      {totalPages > 1 && (
        <nav className="flex items-center justify-center gap-3 pt-2">
          <Link
            href={hrefFor(Math.max(1, page - 1))}
            className={`inline-flex h-9 items-center rounded-lg border px-4 text-sm font-medium ${
              page <= 1 ? "pointer-events-none opacity-40" : "hover:bg-accent"
            }`}
          >
            {previousLabel}
          </Link>
          <span className="text-sm tabular-nums text-muted-foreground">
            {page} / {totalPages}
          </span>
          <Link
            href={hrefFor(Math.min(totalPages, page + 1))}
            className={`inline-flex h-9 items-center rounded-lg border px-4 text-sm font-medium ${
              page >= totalPages ? "pointer-events-none opacity-40" : "hover:bg-accent"
            }`}
          >
            {nextLabel}
          </Link>
        </nav>
      )}
    </div>
  );
}