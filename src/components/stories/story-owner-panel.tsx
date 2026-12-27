"use client";

import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useLocale, useTranslations } from "next-intl";
import {
  Eye,
  Heart,
  Trash2,
  Pencil,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import { api, ApiClientError } from "@/lib/api-client";
import { Link } from "@/i18n/navigation";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { useToast } from "@/hooks/use-toast";
import { formatRelativeTime } from "@/lib/format";

interface Viewer {
  id: string;
  username: string;
  name: string | null;
  avatarUrl: string | null;
  viewCount: number;
  lastViewedAt: string;
  reaction: string | null;
}

interface OwnerStats {
  totalViews: number;
  uniqueViewers: number;
  totalReactions: number;
  reactionBreakdown: Array<{ emoji: string; count: number }>;
  viewers: Viewer[];
}

interface StoryOwnerPanelProps {
  storyId: string;
  onDeleted(): void;
  onEdit(): void;
}

/**
 * Owner-only stats panel shown inside the story viewer.
 * Displays view + reaction totals, and an expandable list of viewers
 * with per-viewer view counts and reactions.
 */
export function StoryOwnerPanel({ storyId, onDeleted, onEdit }: StoryOwnerPanelProps) {
  const t = useTranslations("social");
  const tCommon = useTranslations("common");
  const tRoot = useTranslations();
  const locale = useLocale();
  const toast = useToast();
  const queryClient = useQueryClient();

  const [expanded, setExpanded] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);

  // CHANGE (db-load): still only polls while the panel is expanded, but 45s
  // instead of 15s. Viewer counts are a vanity metric — nobody perceives the
  // difference, and it cuts this panel's traffic by 3×.
  const stats = useQuery({
    queryKey: ["stories", "owner-stats", storyId],
    queryFn: () => api.get<OwnerStats>(`/stories/${storyId}/viewers`),
    staleTime: 30_000,
    refetchInterval: expanded ? 45_000 : false,
    refetchIntervalInBackground: false,
  });

  const deleteMutation = useMutation({
    mutationFn: () => api.del(`/stories/${storyId}`),
    onSuccess: () => {
      toast.success(t("storyDeleted", { defaultValue: "Story deleted" }));
      void queryClient.invalidateQueries({ queryKey: ["stories"] });
      onDeleted();
    },
    onError: (error) => {
      toast.error(
        tRoot("errors.generic"),
        error instanceof ApiClientError ? error.message : undefined,
      );
    },
  });

  const data = stats.data;
  const totalViews = data?.totalViews ?? 0;
  const totalReactions = data?.totalReactions ?? 0;
  const viewers = data?.viewers ?? [];
  const breakdown = data?.reactionBreakdown ?? [];

  return (
    <>
      <div
        className="w-full rounded-2xl bg-white/10 p-3 text-white backdrop-blur-sm"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="inline-flex flex-1 items-center gap-3 rounded-lg px-2 py-1.5 transition-colors hover:bg-white/10"
            aria-expanded={expanded}
          >
            <span className="inline-flex items-center gap-1.5 text-sm font-semibold tabular-nums">
              <Eye className="h-4 w-4" aria-hidden="true" />
              {totalViews}
            </span>
            <span className="inline-flex items-center gap-1.5 text-sm font-semibold tabular-nums">
              <Heart className="h-4 w-4" aria-hidden="true" />
              {totalReactions}
            </span>
            <span className="ms-auto text-xs text-white/70">
              {t("viewersList", { defaultValue: "Viewers" })}
            </span>
            {expanded ? (
              <ChevronDown className="h-4 w-4" aria-hidden="true" />
            ) : (
              <ChevronUp className="h-4 w-4" aria-hidden="true" />
            )}
          </button>

          <Button
            variant="ghost"
            size="icon"
            onClick={onEdit}
            className="h-8 w-8 text-white hover:bg-white/20"
            aria-label={tCommon("edit")}
          >
            <Pencil className="h-4 w-4" aria-hidden="true" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            onClick={() => setDeleteOpen(true)}
            className="h-8 w-8 text-red-300 hover:bg-red-500/20"
            aria-label={tCommon("delete")}
          >
            <Trash2 className="h-4 w-4" aria-hidden="true" />
          </Button>
        </div>

        {expanded && (
          <div className="mt-3 space-y-3 border-t border-white/15 pt-3">
            {breakdown.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {breakdown.map(({ emoji, count }) => (
                  <span
                    key={emoji}
                    className="inline-flex items-center gap-1 rounded-full bg-white/15 px-2 py-0.5 text-xs tabular-nums"
                  >
                    <span className="text-base leading-none">{emoji}</span>
                    {count}
                  </span>
                ))}
              </div>
            )}

            {viewers.length === 0 ? (
              <p className="py-4 text-center text-xs text-white/60">
                {t("noViewersYet", { defaultValue: "No viewers yet" })}
              </p>
            ) : (
              <ul className="max-h-56 space-y-1.5 overflow-y-auto pe-1">
                {viewers.map((v) => (
                  <li key={v.id} className="flex items-center gap-2 text-xs">
                    <Link
                      href={`/authors/${v.username}`}
                      className="shrink-0"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <Avatar
                        src={v.avatarUrl}
                        name={v.name ?? v.username}
                        size="sm"
                        className="h-7 w-7"
                      />
                    </Link>
                    <Link
                      href={`/authors/${v.username}`}
                      className="min-w-0 flex-1 truncate font-medium hover:underline"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {v.name ?? v.username}
                    </Link>
                    {v.viewCount > 1 && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-white/15 px-1.5 py-0.5 text-[10px] tabular-nums">
                        <Eye className="h-3 w-3" aria-hidden="true" />
                        {v.viewCount}
                      </span>
                    )}
                    {v.reaction && <span className="text-base leading-none">{v.reaction}</span>}
                    <span className="shrink-0 text-[10px] text-white/50">
                      {formatRelativeTime(v.lastViewedAt, locale)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>

      <ConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title={t("deleteStory", { defaultValue: "Delete story" })}
        description={tRoot("common.confirm")}
        confirmLabel={tCommon("delete")}
        destructive
        onConfirm={() => deleteMutation.mutate()}
      />
    </>
  );
}