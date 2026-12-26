import { getTranslations } from "next-intl/server";
import { BookOpen, Eye, FileText, Heart, Layers, MessageSquare, Plus } from "lucide-react";
import { Link } from "@/i18n/navigation";
import {
  listAuthorArticles,
  listAuthorBooks,
  type AuthorContentCard,
} from "@/server/users/profile.service";
import { listPostsByAuthor } from "@/server/social/post.service";
import { PostCard } from "@/components/social/post-card";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatCompact, formatCurrency, formatRelativeTime } from "@/lib/format";
import type { PublicProfile } from "@/types/user.types";

export type ProfileTab = "articles" | "books" | "posts";

const TABS: ProfileTab[] = ["articles", "books", "posts"];

/** Coerce an untrusted search param into a known tab. */
export function normalizeProfileTab(value: string | string[] | undefined): ProfileTab {
  const single = Array.isArray(value) ? value[0] : value;
  return TABS.includes(single as ProfileTab) ? (single as ProfileTab) : "articles";
}

export interface ProfileContentProps {
  profile: PublicProfile;
  viewerId: string | null;
  isOwner: boolean;
  locale: string;
  tab: ProfileTab;
  page: number;
  basePath?: string;
  pageSize?: number;
}

function hrefFor(base: string, tab: ProfileTab, page: number): string {
  const params = new URLSearchParams();
  if (tab !== "articles") params.set("tab", tab);
  if (page > 1) params.set("page", String(page));
  const qs = params.toString();
  return qs ? `${base}?${qs}` : base;
}

/**
 * URL-driven content tabs. Rendered on the server so every card is a real link
 * to its landing page and works without JavaScript.
 */
export async function ProfileContent({
  profile,
  viewerId,
  isOwner,
  locale,
  tab,
  page,
  basePath,
  pageSize = 12,
}: ProfileContentProps) {
  const t = await getTranslations("profile");
  const tCommon = await getTranslations("common");
  const tNav = await getTranslations("nav");
  const tAuthors = await getTranslations("authors");

  const base = basePath ?? `/authors/${profile.username}`;
  const query = { page, pageSize };

  const tabs = [
    { key: "articles" as const, label: tNav("articles"), count: profile.stats.articles },
    { key: "books" as const, label: tNav("books"), count: profile.stats.books },
    { key: "posts" as const, label: t("posts"), count: profile.stats.posts },
  ];

  const posts = tab === "posts" ? await listPostsByAuthor(profile.id, viewerId, query) : null;
  const content =
    tab === "articles"
      ? await listAuthorArticles(profile.id, query)
      : tab === "books"
        ? await listAuthorBooks(profile.id, query)
        : null;

  const total = posts ? posts.meta.total : (content?.meta.total ?? 0);
  const totalPages = posts ? posts.meta.totalPages : (content?.meta.totalPages ?? 1);
  const isEmpty = posts ? posts.items.length === 0 : (content?.items.length ?? 0) === 0;

  const emptyLabel =
    tab === "articles" ? tAuthors("noArticles") : tab === "books" ? t("noBooks") : t("noPosts");

  const accessLabel = (item: AuthorContentCard) =>
    item.access === "FREE"
      ? tCommon("free")
      : item.access === "PAID"
        ? formatCurrency(item.priceCents, item.currencyCode, locale)
        : tCommon("subscribersOnly");

  return (
    <section className="space-y-5">
      <div
        role="tablist"
        aria-label={t("contentTitle")}
        className="flex gap-1 overflow-x-auto border-b"
      >
        {tabs.map((item) => {
          const active = item.key === tab;
          return (
            <Link
              key={item.key}
              role="tab"
              aria-selected={active}
              href={hrefFor(base, item.key, 1)}
              className={`-mb-px inline-flex shrink-0 items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-medium transition-colors ${
                active
                  ? "border-primary text-primary"
                  : "border-transparent text-muted-foreground hover:text-foreground"
              }`}
            >
              {item.label}
              <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] tabular-nums">
                {item.count}
              </span>
            </Link>
          );
        })}
      </div>

      {isEmpty ? (
        <Card>
          <CardContent className="space-y-3 p-10 text-center">
            <p className="text-sm text-muted-foreground">{emptyLabel}</p>
            {isOwner && tab !== "posts" && (
              <Button asChild size="sm" variant="outline">
                <Link href="/editor">
                  <Plus className="me-1.5 h-4 w-4" aria-hidden="true" />
                  {t("createContent")}
                </Link>
              </Button>
            )}
          </CardContent>
        </Card>
      ) : posts ? (
        <div className="space-y-4">
          {posts.items.map((post) => (
            <PostCard key={post.id} post={post} />
          ))}
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          {(content?.items ?? []).map((item) => {
            const href = tab === "books" ? `/books/${item.slug}` : `/articles/${item.slug}`;
            const TypeIcon = tab === "books" ? BookOpen : FileText;
            return (
              // CHANGE (seo): the whole card is ONE link, so aria-label gives it
              // a single accessible name while the cover below carries a
              // descriptive alt for image search — no double announcing.
              <Link key={item.id} href={href} className="group" aria-label={item.title}>
                <Card className="ink-card-hover h-full overflow-hidden">
                  <div className="flex gap-4 p-4">
                    <div className="h-24 w-16 shrink-0 overflow-hidden rounded-lg bg-muted">
                      {item.coverImageUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={item.coverImageUrl}
                          alt={item.title}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <span className="aurora flex h-full w-full items-center justify-center">
                          <TypeIcon className="ink-text h-5 w-5" aria-hidden="true" />
                        </span>
                      )}
                    </div>

                    <div className="min-w-0 flex-1 space-y-2">
                      <p className="line-clamp-2 font-semibold leading-6 tracking-tight group-hover:text-primary">
                        {item.title}
                      </p>

                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant="outline" className="text-[10px]">
                          {accessLabel(item)}
                        </Badge>
                        {item.chapterCount !== null && (
                          <Badge variant="secondary" className="gap-1 text-[10px] tabular-nums">
                            <Layers className="h-3 w-3" aria-hidden="true" />
                            {item.chapterCount} {t("chapters")}
                          </Badge>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
                        <span className="inline-flex items-center gap-1 tabular-nums">
                          <Heart className="h-3 w-3" aria-hidden="true" />
                          {formatCompact(item.likeCount, locale)}
                        </span>
                        <span className="inline-flex items-center gap-1 tabular-nums">
                          <MessageSquare className="h-3 w-3" aria-hidden="true" />
                          {formatCompact(item.commentCount, locale)}
                        </span>
                        <span className="inline-flex items-center gap-1 tabular-nums">
                          <Eye className="h-3 w-3" aria-hidden="true" />
                          {formatCompact(item.viewCount, locale)}
                        </span>
                        {item.publishedAt && (
                          <span>{formatRelativeTime(item.publishedAt, locale)}</span>
                        )}
                      </div>
                    </div>
                  </div>
                </Card>
              </Link>
            );
          })}
        </div>
      )}

      {totalPages > 1 && (
        <nav
          className="flex items-center justify-center gap-3 pt-2"
          aria-label={tCommon("pagination")}
        >
          <Link
            href={hrefFor(base, tab, Math.max(1, page - 1))}
            aria-disabled={page <= 1}
            className={`inline-flex h-9 items-center rounded-lg border px-4 text-sm font-medium ${
              page <= 1 ? "pointer-events-none opacity-40" : "hover:bg-accent"
            }`}
          >
            {tCommon("previous")}
          </Link>
          <span className="text-sm tabular-nums text-muted-foreground">
            {page} / {totalPages}
          </span>
          <Link
            href={hrefFor(base, tab, Math.min(totalPages, page + 1))}
            aria-disabled={page >= totalPages}
            className={`inline-flex h-9 items-center rounded-lg border px-4 text-sm font-medium ${
              page >= totalPages ? "pointer-events-none opacity-40" : "hover:bg-accent"
            }`}
          >
            {tCommon("next")}
          </Link>
        </nav>
      )}

      {total > pageSize && (
        <p className="text-center text-xs tabular-nums text-muted-foreground">
          {formatCompact(total, locale)}
        </p>
      )}
    </section>
  );
}
