"use client";

import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { ArrowLeft, Plus, Search } from "lucide-react";
import { api } from "@/lib/api-client";
import { useAuth } from "@/hooks/use-auth";
import { useDebounce } from "@/hooks/use-debounce";
import { usePresence, usePresenceHeartbeat } from "@/hooks/use-presence";
import { Link, usePathname, useRouter } from "@/i18n/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { ConversationList } from "./conversation-list";
import { NewConversationDialog } from "./new-conversation-dialog";
import type { ConversationSummary } from "@/server/messaging/conversation.service";

/**
 * Shared shell for /messages and /messages/[conversationId].
 *
 * CHANGE (messaging-ui): the shell now owns the FULL viewport (h-dvh) instead
 * of a rounded card sized with h-[calc(100dvh-8rem)] inside the dashboard
 * chrome. The old calc + the dashboard main's padding + min-h-[500px] pushed
 * the total height past the viewport and produced page-level scrollbars.
 * A single flex row with min-h-0 children keeps ALL scrolling inside the
 * conversation list and the thread — never on the page itself.
 *
 * The sidebar stays mounted across navigations; only the main area swaps.
 * `activeId` is derived from the URL so Back/Forward and deep links work.
 */
export function MessagesAppShell({ children }: { children: React.ReactNode }) {
  const t = useTranslations("messages");
  const { user } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const [search, setSearch] = useState("");
  const [newOpen, setNewOpen] = useState(false);
  const debouncedSearch = useDebounce(search, 250);

  // CHANGE (presence): announce "I'm online" while the messenger is open.
  // Heartbeats pause automatically when the tab is hidden, so a background
  // tab flips to offline after the Redis TTL (~70s) — matching how mainstream
  // messengers treat foreground activity.
  usePresenceHeartbeat();

  // Extract conversation id from pathname: /messages/abc → "abc"; /messages → null
  const activeId = useMemo(() => {
    const match = pathname.match(/\/messages\/([^/]+)$/);
    return match ? match[1]! : null;
  }, [pathname]);

  const hasActive = activeId !== null;

  const { data, isLoading } = useQuery({
    queryKey: ["messages", "conversations"],
    queryFn: () =>
      api.getPage<ConversationSummary>("/messages", { query: { page: 1, pageSize: 50 } }),
    refetchInterval: 15_000,
    enabled: Boolean(user),
  });

  // CHANGE (presence): resolve online status for every conversation partner
  // in one batched query (server caps the batch at 100 ids).
  const partnerIds = useMemo(
    () =>
      (data?.items ?? [])
        .map((c) => c.other?.id)
        .filter((id): id is string => Boolean(id)),
    [data?.items],
  );
  const { isOnline } = usePresence(partnerIds);
  const onlineIds = useMemo(
    () => new Set(partnerIds.filter((id) => isOnline(id))),
    [partnerIds, isOnline],
  );

  const conversations = (data?.items ?? []).filter((conversation) => {
    if (!debouncedSearch.trim()) return true;
    const term = debouncedSearch.toLowerCase();
    const other = conversation.other;
    return (
      other?.username.toLowerCase().includes(term) ||
      (other?.name ?? "").toLowerCase().includes(term)
    );
  });

  if (!user) return null;

  return (
    <div className="flex h-dvh w-full overflow-hidden bg-card">
      {/* Sidebar */}
      <aside
        className={cn(
          "min-h-0 w-full flex-col border-e bg-card lg:flex lg:w-[360px] lg:shrink-0",
          hasActive ? "hidden lg:flex" : "flex",
        )}
      >
        <div className="flex shrink-0 items-center gap-2 border-b px-4 py-3">
          {/* CHANGE (messaging-ui): the platform chrome is gone on this route,
              so the shell provides its own way back to the app. */}
          <Link
            href="/posts"
            aria-label={t("backToPlatform", { defaultValue: "Back to Harbook" })}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          >
            <ArrowLeft className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
          </Link>
          <h1 className="flex-1 text-lg font-bold tracking-tight">{t("title")}</h1>
          <Button
            size="icon"
            variant="ghost"
            onClick={() => setNewOpen(true)}
            aria-label={t("newConversation")}
            className="h-8 w-8"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
          </Button>
        </div>

        <div className="shrink-0 border-b p-3">
          <div className="relative">
            <Search
              className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t("search")}
              className="ps-9"
              aria-label={t("search")}
            />
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto">
          <ConversationList
            conversations={conversations}
            activeId={activeId}
            viewerId={user.id}
            loading={isLoading}
            onlineIds={onlineIds}
            onSelect={(id) => router.push(`/messages/${id}`)}
          />
        </div>
      </aside>

      {/* Main content (children = empty state OR thread) */}
      <main
        className={cn(
          "min-h-0 min-w-0 flex-1 flex-col",
          hasActive ? "flex" : "hidden lg:flex",
        )}
      >
        {children}
      </main>

      <NewConversationDialog open={newOpen} onOpenChange={setNewOpen} />
    </div>
  );
}