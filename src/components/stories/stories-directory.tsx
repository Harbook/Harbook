"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocale, useTranslations } from "next-intl";
import { ChevronLeft, Plus, RefreshCw, Sparkles } from "lucide-react";
import { api } from "@/lib/api-client";
import { Link, useRouter } from "@/i18n/navigation";
import { useAuth } from "@/hooks/use-auth";
import { StoryRing } from "@/components/stories/story-ring";
import { StoryComposer } from "@/components/stories/story-composer";
import { EmptyState } from "@/components/shared/empty-state";
import { ErrorState } from "@/components/shared/error-state";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { formatRelativeTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import { STORY_FILTERS, type StorySticker } from "@/config/story-studio";

interface DirectoryStory {
  id: string;
  mediaType: string;
  mediaUrl: string;
  backgroundColor: string | null;
  textOverlay: string | null;
  mediaFilter?: string | null;
  stickers?: StorySticker[];
  createdAt: string;
  viewed: boolean;
}
interface DirectoryGroup {
  author: { id: string; username: string; name: string | null; avatarUrl: string | null };
  stories: DirectoryStory[];
  hasUnviewed: boolean;
}

function StoryThumb({ story }: { story: DirectoryStory }) {
  const filterCss = STORY_FILTERS.find((f) => f.id === story.mediaFilter)?.css ?? "none";
  const isGradient = story.mediaUrl.startsWith("linear-gradient") || story.mediaUrl.startsWith("#");
  if (isGradient) {
    return (
      <span
        className="flex h-full w-full items-center justify-center p-1 text-center text-[8px] font-semibold text-white"
        style={{ background: story.backgroundColor ?? story.mediaUrl, filter: filterCss }}
      >
        <span className="line-clamp-3">{story.textOverlay ?? "✨"}</span>
      </span>
    );
  }
  if (story.mediaType === "VIDEO") {
    return (
      <video
        src={story.mediaUrl}
        muted
        preload="metadata"
        className="h-full w-full object-cover"
        style={{ filter: filterCss }}
      />
    );
  }
  // eslint-disable-next-line @next/next/no-img-element
  return (
    <img
      src={story.mediaUrl}
      alt=""
      loading="lazy"
      className="h-full w-full object-cover"
      style={{ filter: filterCss }}
    />
  );
}

export function StoriesDirectory() {
  const t = useTranslations("social");
  const locale = useLocale();
  const { user } = useAuth();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [composerOpen, setComposerOpen] = useState(false);

  const tray = useQuery({
    queryKey: ["stories", "tray"],
    queryFn: () => api.get<{ items: DirectoryGroup[] }>("/stories").then((d) => d.items),
    enabled: Boolean(user),
    staleTime: 30_000,
  });

  if (!user) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-16">
        <EmptyState
          icon={Sparkles}
          title={t("storiesTitle", { defaultValue: "Stories" })}
          description={t("loginToSeeStories", {
            defaultValue: "Log in to see stories from people you follow",
          })}
          action={
            <Button asChild>
              <Link href="/login?next=%2Fstories">{t("login", { defaultValue: "Log in" })}</Link>
            </Button>
          }
        />
      </div>
    );
  }

  const groups = tray.data ?? [];
  const ownGroup = groups.find((g) => g.author.id === user.id);
  const others = groups.filter((g) => g.author.id !== user.id);

  const openGroup = (group: DirectoryGroup) => {
    const target = group.stories.find((s) => !s.viewed) ?? group.stories[0];
    if (target) router.push(`/stories/${target.id}`);
  };

  return (
    <div className="mx-auto max-w-[1100px] space-y-8 px-4 py-10 sm:px-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link
            href="/posts"
            className="mb-1 inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
          >
            <ChevronLeft className="h-3.5 w-3.5 rtl:rotate-180" aria-hidden="true" />
            {t("backToFeed", { defaultValue: "Back to feed" })}
          </Link>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
            {t("storiesTitle", { defaultValue: "Stories" })}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {t("storiesDesc", { defaultValue: "Moments from people you follow" })}
          </p>
        </div>
        <Button
          variant="outline"
          size="icon"
          onClick={() => void tray.refetch()}
          aria-label={t("retry", { defaultValue: "Refresh" })}
        >
          <RefreshCw
            className={cn("h-4 w-4", tray.isFetching && "animate-spin")}
            aria-hidden="true"
          />
        </Button>
      </header>

      {/* Your story — the add CTA here is PERMANENT, with or without stories. */}
      <section className="space-y-3">
        <h2 className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">
          {t("yourStories", { defaultValue: "Your stories" })}
        </h2>
        <div className="flex flex-wrap items-start gap-3">
          <button
            type="button"
            onClick={() => setComposerOpen(true)}
            className="flex h-40 w-24 shrink-0 flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-primary/40 text-primary transition-colors hover:bg-primary/5"
          >
            <span className="flex h-10 w-10 items-center justify-center rounded-full bg-primary/10">
              <Plus className="h-5 w-5" aria-hidden="true" />
            </span>
            <span className="text-[11px] font-medium">
              {t("addStory", { defaultValue: "Add story" })}
            </span>
          </button>

          {(ownGroup?.stories ?? []).map((story) => (
            <Link
              key={story.id}
              href={`/stories/${story.id}`}
              className="group relative h-40 w-24 shrink-0 overflow-hidden rounded-xl border shadow-sm transition-transform hover:scale-[1.03]"
            >
              <StoryThumb story={story} />
              <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 to-transparent p-1.5 text-[9px] text-white">
                {formatRelativeTime(story.createdAt, locale)}
              </span>
            </Link>
          ))}

          {!tray.isLoading && !ownGroup && (
            <p className="self-center text-sm text-muted-foreground">
              {t("noOwnStories", { defaultValue: "Share your first moment — it lasts 24 hours" })}
            </p>
          )}
        </div>
      </section>

      {/* Everyone else */}
      <section className="space-y-3">
        <h2 className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">
          {t("allStories", { defaultValue: "All stories" })}
        </h2>

        {tray.isLoading ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 6 }).map((_, i) => (
              <Skeleton key={i} className="h-24 w-full rounded-xl" />
            ))}
          </div>
        ) : tray.isError ? (
          <ErrorState onRetry={() => void tray.refetch()} />
        ) : others.length === 0 ? (
          <EmptyState
            icon={Sparkles}
            title={t("noStoriesYet", { defaultValue: "Follow people to see their stories here" })}
            description={t("storiesDesc", { defaultValue: "Moments from people you follow" })}
            action={
              <Button asChild variant="outline">
                <Link href="/authors">
                  {t("browseAuthors", { defaultValue: "Browse authors" })}
                </Link>
              </Button>
            }
          />
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {others.map((group) => (
              <Card
                key={group.author.id}
                className="ink-card-hover cursor-pointer"
                onClick={() => openGroup(group)}
              >
                <CardContent className="flex items-center gap-3 p-4">
                  <StoryRing
                    avatarUrl={group.author.avatarUrl}
                    name={group.author.name ?? group.author.username}
                    hasUnviewed={group.hasUnviewed}
                    size="sm"
                    onClick={() => openGroup(group)}
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold">
                      {group.author.name ?? group.author.username}
                    </p>
                    <p className="text-[11px] text-muted-foreground">
                      {t("storyCount", {
                        defaultValue: "{count} stories",
                        count: group.stories.length,
                      })}
                      {" · "}
                      {formatRelativeTime(
                        group.stories[group.stories.length - 1]!.createdAt,
                        locale,
                      )}
                    </p>
                  </div>
                  <div className="flex -space-x-2 rtl:space-x-reverse">
                    {group.stories.slice(-3).map((s) => (
                      <span
                        key={s.id}
                        className="h-12 w-8 overflow-hidden rounded-md border-2 border-card shadow-sm"
                      >
                        <StoryThumb story={s} />
                      </span>
                    ))}
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </section>

      {composerOpen && (
        <StoryComposer
          activeCount={ownGroup?.stories.length ?? 0}
          onClose={() => setComposerOpen(false)}
          onCreated={() => {
            setComposerOpen(false);
            void queryClient.invalidateQueries({ queryKey: ["stories"] });
          }}
        />
      )}
    </div>
  );
}
