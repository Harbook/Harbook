"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import {
  Bell,
  BookOpen,
  Compass,
  FileText,
  Home,
  LayoutDashboard,
  Library,
  MessageCircle,
  RefreshCw,
  Rss,
  Search,
  Settings,
  TrendingUp,
  Users,
} from "lucide-react";
import { Link } from "@/i18n/navigation";
import { api } from "@/lib/api-client";
import { useAuth } from "@/hooks/use-auth";
import { useDebounce } from "@/hooks/use-debounce";
import { cn, truncate } from "@/lib/utils";
import { FollowButton, PostCard, PostComposer, type PostCardData } from "@/components/social";
import { FeedArticleCard } from "@/components/social/feed-article-card";
import { FeedBookCard } from "@/components/social/feed-book-card";
import { EmptyState } from "@/components/shared/empty-state";
import { ErrorState } from "@/components/shared/error-state";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { OpportunityCard } from "@/components/collaboration/opportunity-card";
import {
  useFeedOpportunities,
  useOpportunityInteraction,
  type OpportunityCardData,
} from "@/hooks/use-collaboration-opportunities";
import { FEED_FREQUENCY_RULES } from "@/config/collaboration";
import { useCollaborationPreferences } from "@/hooks/use-collaboration-discovery";
import { useFeedArticles, useFeedBooks } from "@/hooks/use-feed-content";
import { StoriesTray } from "@/components/stories/stories-tray";

type Sort = "recent" | "popular";

interface CategoryOption {
  id: string;
  slug: string;
  name: string;
}

/**
 * Skeleton that matches the actual PostCard layout.
 * Shows avatar, name, text lines, and media placeholder.
 */
function PostSkeleton() {
  return (
    <div className="ink-card space-y-3 p-5">
      <div className="flex items-center gap-3">
        <Skeleton className="h-10 w-10 rounded-full" />
        <div className="flex-1 space-y-1.5">
          <Skeleton className="h-3.5 w-32" />
          <Skeleton className="h-2.5 w-24" />
        </div>
      </div>
      <div className="space-y-2">
        <Skeleton className="h-3 w-full" />
        <Skeleton className="h-3 w-4/5" />
        <Skeleton className="h-3 w-3/5" />
      </div>
      <Skeleton className="h-52 w-full rounded-xl" />
      <div className="flex gap-4 border-t pt-3">
        <Skeleton className="h-8 w-16" />
        <Skeleton className="h-8 w-16" />
        <Skeleton className="h-8 w-16" />
        <Skeleton className="h-8 w-16" />
      </div>
    </div>
  );
}

export function PostsHome() {
  const t = useTranslations();
  const { user } = useAuth();
  const queryClient = useQueryClient();

  const [sort, setSort] = useState<Sort>("recent");
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebounce(search, 350);
  const q = debouncedSearch.trim();

  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const feedContainerRef = useRef<HTMLDivElement | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [pullDistance, setPullDistance] = useState(0);
  const touchStartY = useRef(0);
  const isPulling = useRef(false);

  const feedArticles = useFeedArticles(Boolean(user));
  const feedBooks = useFeedBooks(Boolean(user));

  // Feed query
  const feed = useInfiniteQuery({
    queryKey: ["posts", "public", sort, q],
    queryFn: ({ pageParam }) =>
      api.getPage<PostCardData>("/posts", {
        query: { page: pageParam, pageSize: 15, sort, ...(q ? { q } : {}) },
      }),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.meta.hasNext ? last.meta.page + 1 : undefined),
  });

  const posts = useMemo(() => {
    const map = new Map<string, PostCardData>();
    for (const page of feed.data?.pages ?? []) {
      for (const item of page.items) {
        if (!map.has(item.id)) map.set(item.id, item);
      }
    }
    return Array.from(map.values());
  }, [feed.data]);

  const total = feed.data?.pages[0]?.meta.total ?? 0;

  // Collaboration opportunities
  const discoveryPreferences = useCollaborationPreferences(Boolean(user));
  const feedRules = FEED_FREQUENCY_RULES[discoveryPreferences.data?.feedFrequency ?? "NORMAL"];
  const opportunities = useFeedOpportunities(feedRules.max > 0);
  const interaction = useOpportunityInteraction();
  const [dismissedIds, setDismissedIds] = useState<string[]>([]);

  const visibleOpportunities = useMemo(
    () => (opportunities.data?.items ?? []).filter((item) => !dismissedIds.includes(item.id)),
    [opportunities.data, dismissedIds],
  );

  const dismissOpportunity = (opportunityId: string) => {
    setDismissedIds((previous) => [...previous, opportunityId]);
    interaction.mutate({ id: opportunityId, kind: "DISMISSED" });
  };

  /**
   * Interleave a bounded number of opportunity and content cards into the
   * existing timeline. Post ranking, pagination and dedup stay untouched.
   */
  const timeline = useMemo(() => {
    type Entry =
      | { kind: "post"; id: string; post: PostCardData }
      | { kind: "opportunity"; id: string; opportunity: OpportunityCardData }
      | { kind: "article"; id: string; article: FeedArticleCard }
      | { kind: "book"; id: string; book: FeedBookCard };

    const entries: Entry[] = [];
    let opportunitySlot = 0;
    let contentSlot = 0;

    const contentPool: Array<
      | { kind: "article"; id: string; article: FeedArticleCard }
      | { kind: "book"; id: string; book: FeedBookCard }
    > = [];

    for (const article of feedArticles.data ?? []) {
      contentPool.push({ kind: "article", id: article.id, article });
    }
    for (const book of feedBooks.data ?? []) {
      contentPool.push({ kind: "book", id: book.id, book });
    }

    const OPPORTUNITY_EVERY = feedRules.every > 0 ? feedRules.every : 5;
    const CONTENT_EVERY = 8;
    const MAX_OPPORTUNITIES = feedRules.max > 0 ? feedRules.max : 3;
    const MAX_CONTENT = 4;

    posts.forEach((post, index) => {
      entries.push({ kind: "post", id: post.id, post });

      const opportunityDue = OPPORTUNITY_EVERY > 0 && (index + 1) % OPPORTUNITY_EVERY === 0;
      if (
        opportunityDue &&
        opportunitySlot < MAX_OPPORTUNITIES &&
        opportunitySlot < visibleOpportunities.length
      ) {
        const opportunity = visibleOpportunities[opportunitySlot]!;
        entries.push({
          kind: "opportunity",
          id: opportunity.id,
          opportunity,
        });
        opportunitySlot += 1;
      }

      const contentDue = CONTENT_EVERY > 0 && (index + 1) % CONTENT_EVERY === 0;
      if (contentDue && contentSlot < MAX_CONTENT && contentSlot < contentPool.length) {
        const content = contentPool[contentSlot]!;
        entries.push(content);
        contentSlot += 1;
      }
    });

    return entries;
  }, [
    posts,
    visibleOpportunities,
    feedArticles.data,
    feedBooks.data,
    feedRules.every,
    feedRules.max,
  ]);

  // Trending
  const trending = useQuery({
    queryKey: ["posts", "trending"],
    queryFn: () => api.getPage<PostCardData>("/feed/trending", { query: { pageSize: 5, days: 7 } }),
    staleTime: 60_000,
  });

  const suggestedAuthors = useMemo(() => {
    const map = new Map<string, PostCardData["author"]>();
    for (const item of trending.data?.items ?? []) {
      if (item.author.id === user?.id) continue;
      if (!map.has(item.author.id)) map.set(item.author.id, item.author);
    }
    return Array.from(map.values()).slice(0, 5);
  }, [trending.data, user?.id]);

  // Categories
  const categories = useQuery({
    queryKey: ["categories", "active"],
    queryFn: async () => {
      const data = await api.get<{ categories?: CategoryOption[] } | CategoryOption[]>(
        "/categories",
      );
      return Array.isArray(data) ? data : (data.categories ?? []);
    },
    staleTime: 5 * 60_000,
  });

  // Viewer stats
  const stats = useQuery({
    queryKey: ["posts", "viewer-stats", user?.id],
    queryFn: async () => {
      const [mine, followers, following] = await Promise.all([
        api.getPage<PostCardData>("/posts", { query: { authorId: user!.id, pageSize: 1 } }),
        api.getPage("/follows", { query: { type: "followers", pageSize: 1 } }),
        api.getPage("/follows", { query: { type: "following", pageSize: 1 } }),
      ]);
      return {
        posts: mine.meta.total,
        followers: followers.meta.total,
        following: following.meta.total,
      };
    },
    enabled: Boolean(user?.id),
    staleTime: 30_000,
  });

  // Infinite scroll
  const hasNextPage = feed.hasNextPage;
  const isFetchingNextPage = feed.isFetchingNextPage;
  const fetchNextPage = feed.fetchNextPage;

  useEffect(() => {
    const node = sentinelRef.current;
    if (!node) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting && hasNextPage && !isFetchingNextPage) {
          void fetchNextPage();
        }
      },
      { rootMargin: "400px" },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage]);

  // Pull-to-refresh (mobile)
  const handleTouchStart = useCallback((event: React.TouchEvent) => {
    if (feedContainerRef.current?.scrollTop === 0) {
      touchStartY.current = event.touches[0]!.clientY;
      isPulling.current = true;
    }
  }, []);

  const handleTouchMove = useCallback((event: React.TouchEvent) => {
    if (!isPulling.current) return;
    const diff = event.touches[0]!.clientY - touchStartY.current;
    if (diff > 0 && feedContainerRef.current?.scrollTop === 0) {
      setPullDistance(Math.min(diff * 0.5, 100));
    }
  }, []);

  const handleTouchEnd = useCallback(async () => {
    if (pullDistance > 60) {
      setIsRefreshing(true);
      await feed.refetch();
      setIsRefreshing(false);
    }
    isPulling.current = false;
    setPullDistance(0);
  }, [pullDistance, feed]);

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ["posts"] });
    void queryClient.invalidateQueries({ queryKey: ["feed"] });
  };

  // Combine articles and books for sidebar
  const sidebarContent = useMemo(() => {
    const items: Array<
      | { kind: "article"; id: string; data: FeedArticleCard }
      | { kind: "book"; id: string; data: FeedBookCard }
    > = [];
    for (const article of feedArticles.data ?? []) {
      items.push({ kind: "article", id: article.id, data: article });
    }
    for (const book of feedBooks.data ?? []) {
      items.push({ kind: "book", id: book.id, data: book });
    }
    // Shuffle for variety
    return items.sort(() => Math.random() - 0.5).slice(0, 4);
  }, [feedArticles.data, feedBooks.data]);

  // Navigation links
  const quickLinks = [
    { href: "/posts", label: t("nav.home"), icon: Home },
    { href: "/explore", label: t("nav.explore"), icon: Compass },
    { href: "/articles", label: t("nav.articles"), icon: FileText },
    { href: "/books", label: t("nav.books"), icon: BookOpen },
    { href: "/authors", label: t("nav.authors"), icon: Users },
  ];

  const memberLinks = [
    { href: "/library", label: t("nav.library"), icon: Library },
    { href: "/messages", label: t("nav.messages"), icon: MessageCircle },
    { href: "/notifications", label: t("nav.notifications"), icon: Bell },
    { href: "/dashboard", label: t("nav.dashboard"), icon: LayoutDashboard },
    { href: "/settings", label: t("nav.settings"), icon: Settings },
  ];

  return (
    <div className="mx-auto max-w-[1400px] px-4 py-8 sm:px-6 sm:py-10">
      {/* Mobile quick links */}
      <div className="no-scrollbar mb-5 flex gap-2 overflow-x-auto lg:hidden">
        {[...quickLinks, ...(user ? memberLinks.slice(0, 3) : [])].map((item) => (
          <Link
            key={item.href}
            href={item.href}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-full border bg-card px-3 py-1.5 text-xs font-medium text-muted-foreground"
          >
            <item.icon className="h-3.5 w-3.5" aria-hidden="true" />
            {item.label}
          </Link>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-[236px_minmax(0,1fr)] xl:grid-cols-[236px_minmax(0,1fr)_300px]">
        {/* Left sidebar */}
        <aside className="hidden lg:sticky lg:top-24 lg:block lg:self-start">
          <div className="max-h-[calc(100dvh-7rem)] space-y-4 overflow-y-auto pb-4">
            {user ? (
              <Card className="ink-card">
                <CardContent className="space-y-3 p-4">
                  <Link href="/profile" className="flex items-center gap-3">
                    <Avatar src={user.avatarUrl} name={user.name ?? user.username} size="md" />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold">{user.name ?? user.username}</p>
                      <p className="truncate text-xs text-muted-foreground">@{user.username}</p>
                    </div>
                  </Link>
                  <dl className="grid grid-cols-3 gap-1 border-t pt-3 text-center">
                    <div>
                      <dt className="text-[10px] uppercase text-muted-foreground">
                        {t("profile.posts")}
                      </dt>
                      <dd className="text-sm font-bold tabular-nums">{stats.data?.posts ?? "—"}</dd>
                    </div>
                    <div>
                      <dt className="text-[10px] uppercase text-muted-foreground">
                        {t("common.followers")}
                      </dt>
                      <dd className="text-sm font-bold tabular-nums">
                        {stats.data?.followers ?? "—"}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[10px] uppercase text-muted-foreground">
                        {t("common.following")}
                      </dt>
                      <dd className="text-sm font-bold tabular-nums">
                        {stats.data?.following ?? "—"}
                      </dd>
                    </div>
                  </dl>
                </CardContent>
              </Card>
            ) : (
              <Card className="ink-card">
                <CardContent className="space-y-3 p-4">
                  <p className="text-sm font-semibold">{t("auth.registerTitle")}</p>
                  <p className="text-xs leading-6 text-muted-foreground">{t("social.guestHint")}</p>
                  <div className="flex flex-col gap-2">
                    <Button asChild size="sm">
                      <Link href="/register">{t("nav.register")}</Link>
                    </Button>
                    <Button asChild size="sm" variant="outline">
                      <Link href="/login">{t("nav.login")}</Link>
                    </Button>
                  </div>
                </CardContent>
              </Card>
            )}

            <nav className="space-y-0.5">
              {quickLinks.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  className={cn(
                    "flex items-center gap-2.5 rounded-md px-3 py-2 text-sm font-medium transition-colors",
                    item.href === "/posts"
                      ? "bg-primary/10 text-primary"
                      : "text-muted-foreground hover:bg-accent hover:text-foreground",
                  )}
                >
                  <item.icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                  {item.label}
                </Link>
              ))}
              {user &&
                memberLinks.map((item) => (
                  <Link
                    key={item.href}
                    href={item.href}
                    className="flex items-center gap-2.5 rounded-md px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                  >
                    <item.icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                    {item.label}
                  </Link>
                ))}
            </nav>

            {(categories.data?.length ?? 0) > 0 && (
              <div className="space-y-2 border-t pt-3">
                <p className="px-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  {t("nav.categories")}
                </p>
                <div className="flex flex-wrap gap-1.5 px-1">
                  {(categories.data ?? []).slice(0, 10).map((category) => (
                    <Link
                      key={category.id}
                      href={`/explore?category=${category.slug}`}
                      className="rounded-full border px-2.5 py-1 text-[11px] text-muted-foreground transition-colors hover:text-foreground"
                    >
                      {category.name}
                    </Link>
                  ))}
                </div>
              </div>
            )}
          </div>
        </aside>

        {/* Main feed */}
        <main
          ref={feedContainerRef}
          className="min-w-0 space-y-5"
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
        >
          <StoriesTray />

          <header className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
                {t("social.publicTimeline")}
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">{t("social.publicFeedDesc")}</p>
            </div>
            <Button variant="outline" size="icon" aria-label={t("common.retry")} onClick={refresh}>
              <RefreshCw
                className={cn("h-4 w-4", (feed.isFetching || isRefreshing) && "animate-spin")}
                aria-hidden="true"
              />
            </Button>
          </header>

          {user && <PostComposer onPosted={refresh} />}

          {/* Search and sort */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-[200px] flex-1">
              <Search
                className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder={t("common.searchPlaceholder")}
                aria-label={t("common.search")}
                className="ps-9"
              />
            </div>
            {(
              [
                { key: "recent", label: t("common.sortRecent") },
                { key: "popular", label: t("common.sortPopular") },
              ] as const
            ).map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setSort(tab.key)}
                className={cn(
                  "rounded-full border px-4 py-1.5 text-sm font-medium transition-colors",
                  sort === tab.key
                    ? "border-transparent bg-primary text-primary-foreground"
                    : "bg-card text-muted-foreground hover:text-foreground",
                )}
              >
                {tab.label}
              </button>
            ))}
            {total > 0 && (
              <Badge variant="secondary" className="tabular-nums">
                {total}
              </Badge>
            )}
          </div>

          {/* Pull-to-refresh indicator */}
          {(pullDistance > 0 || isRefreshing) && (
            <div
              className="flex items-center justify-center py-2"
              style={{ height: `${pullDistance || 40}px` }}
            >
              <RefreshCw
                className={cn(
                  "h-5 w-5 text-muted-foreground transition-transform",
                  (pullDistance > 60 || isRefreshing) && "animate-spin",
                )}
                aria-hidden="true"
              />
            </div>
          )}

          {/* Feed content */}
          {feed.isLoading ? (
            <div className="space-y-4">
              {Array.from({ length: 3 }).map((_, index) => (
                <PostSkeleton key={index} />
              ))}
            </div>
          ) : feed.isError ? (
            <ErrorState onRetry={() => void feed.refetch()} />
          ) : posts.length === 0 ? (
            <EmptyState
              icon={Rss}
              title={t("social.emptyPublicFeed")}
              description={t("social.emptyPublicFeedDesc")}
              action={
                <Button asChild>
                  <Link href="/explore">{t("nav.explore")}</Link>
                </Button>
              }
            />
          ) : (
            <>
              <div className="space-y-4">
                {timeline.map((entry) => {
                  switch (entry.kind) {
                    case "post":
                      return <PostCard key={`post-${entry.id}`} post={entry.post} />;
                    case "opportunity":
                      return (
                        <OpportunityCard
                          key={`opportunity-${entry.id}`}
                          opportunity={entry.opportunity}
                          onDismiss={dismissOpportunity}
                        />
                      );
                    case "article":
                      return (
                        <FeedArticleCard key={`article-${entry.id}`} article={entry.article} />
                      );
                    case "book":
                      return <FeedBookCard key={`book-${entry.id}`} book={entry.book} />;
                  }
                })}
              </div>

              {/* Infinite scroll sentinel */}
              <div ref={sentinelRef} aria-hidden="true" className="h-1" />

              {isFetchingNextPage && (
                <div className="space-y-4">
                  <PostSkeleton />
                </div>
              )}

              {feed.hasNextPage && !isFetchingNextPage && (
                <Button
                  variant="outline"
                  className="w-full"
                  onClick={() => void feed.fetchNextPage()}
                >
                  {t("social.loadMore")}
                </Button>
              )}
            </>
          )}
        </main>

        {/* Right sidebar */}
        <aside className="hidden xl:sticky xl:top-24 xl:block xl:self-start">
          <div className="max-h-[calc(100dvh-7rem)] space-y-4 overflow-y-auto pb-4">
            {/* Trending */}
            <Card>
              <CardContent className="space-y-3 p-4">
                <h2 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-muted-foreground">
                  <TrendingUp className="teal-text h-3.5 w-3.5" aria-hidden="true" />
                  {t("social.trending")}
                </h2>
                {trending.isLoading ? (
                  <div className="space-y-2">
                    {Array.from({ length: 3 }).map((_, index) => (
                      <Skeleton key={index} className="h-12 w-full" />
                    ))}
                  </div>
                ) : (trending.data?.items.length ?? 0) === 0 ? (
                  <p className="text-xs text-muted-foreground">{t("social.emptyPublicFeedDesc")}</p>
                ) : (
                  <ul className="space-y-2">
                    {(trending.data?.items ?? []).map((item) => (
                      <li key={item.id}>
                        <Link
                          href={`/posts/${item.id}`}
                          className="block rounded-md p-2 transition-colors hover:bg-accent"
                        >
                          <p className="truncate text-xs font-semibold">
                            {item.author.name ?? item.author.username}
                          </p>
                          <p className="mt-0.5 line-clamp-2 text-xs leading-5 text-muted-foreground">
                            {truncate(item.body, 90)}
                          </p>
                          <p className="mt-1 text-[10px] tabular-nums text-muted-foreground">
                            {item.likeCount} {t("common.likes")} · {item.commentCount}{" "}
                            {t("common.comments")}
                          </p>
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>

            {/* Who to follow */}
            <Card>
              <CardContent className="space-y-3 p-4">
                <h2 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-muted-foreground">
                  <Users className="amber-text h-3.5 w-3.5" aria-hidden="true" />
                  {t("social.whoToFollow")}
                </h2>
                {suggestedAuthors.length === 0 ? (
                  <p className="text-xs text-muted-foreground">{t("social.emptyPublicFeedDesc")}</p>
                ) : (
                  <ul className="space-y-3">
                    {suggestedAuthors.map((author) => (
                      <li key={author.id} className="flex items-center gap-2">
                        <Link
                          href={`/authors/${author.username}`}
                          className="flex min-w-0 flex-1 items-center gap-2"
                        >
                          <Avatar
                            src={author.avatarUrl}
                            name={author.name ?? author.username}
                            size="sm"
                          />
                          <div className="min-w-0">
                            <p className="truncate text-xs font-medium">
                              {author.name ?? author.username}
                            </p>
                            <p className="truncate text-[10px] text-muted-foreground">
                              @{author.username}
                            </p>
                          </div>
                        </Link>
                        <FollowButton userId={author.id} size="sm" showIcon={false} />
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>

            {/* Discover content - articles and books in sidebar instead of breaking feed */}
            {sidebarContent.length > 0 && (
              <Card>
                <CardContent className="space-y-3 p-4">
                  <h2 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-muted-foreground">
                    <BookOpen className="ink-text h-3.5 w-3.5" aria-hidden="true" />
                    {t("nav.discover", { defaultValue: "Discover" })}
                  </h2>
                  <ul className="space-y-3">
                    {sidebarContent.map((item) => (
                      <li key={item.id}>
                        {item.kind === "article" ? (
                          <FeedArticleCard article={item.data} />
                        ) : (
                          <FeedBookCard book={item.data} />
                        )}
                      </li>
                    ))}
                  </ul>
                  <Button asChild size="sm" variant="outline" className="w-full">
                    <Link href="/explore">{t("common.viewAll")}</Link>
                  </Button>
                </CardContent>
              </Card>
            )}

            {/* Opportunities */}
            {visibleOpportunities.length > 0 && (
              <Card>
                <CardContent className="space-y-3 p-4">
                  <h2 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-muted-foreground">
                    <Users className="teal-text h-3.5 w-3.5" aria-hidden="true" />
                    {t("collaboration.opportunities.sideTitle")}
                  </h2>
                  <ul className="space-y-2">
                    {visibleOpportunities.slice(0, 2).map((item) => (
                      <li key={item.id}>
                        <Link
                          href={`/opportunities/${item.id}`}
                          className="block rounded-md p-2 transition-colors hover:bg-accent"
                        >
                          <p className="truncate text-xs font-semibold">{item.title}</p>
                          <p className="mt-0.5 line-clamp-2 text-[11px] leading-5 text-muted-foreground">
                            {item.summary}
                          </p>
                        </Link>
                      </li>
                    ))}
                  </ul>
                  <Button asChild size="sm" variant="outline" className="w-full">
                    <Link href="/opportunities">{t("collaboration.opportunities.browseAll")}</Link>
                  </Button>
                </CardContent>
              </Card>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
