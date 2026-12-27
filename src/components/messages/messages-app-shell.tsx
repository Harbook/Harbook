"use client";

import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { ArrowLeft, PanelLeftClose, PanelLeftOpen, Plus, Search } from "lucide-react";
import { api } from "@/lib/api-client";
import { useAuth } from "@/hooks/use-auth";
import { useDebounce } from "@/hooks/use-debounce";
import { usePresence, usePresenceHeartbeat } from "@/hooks/use-presence";
import { useMessengerUI, useSidebarCollapsed } from "@/hooks/use-messenger-ui";
import {
  useConversationListChannel,
  useConversationProbe,
} from "@/hooks/use-messenger-sync";
import { sound } from "@/lib/sound-engine";
import { Link, usePathname, useRouter } from "@/i18n/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { ConversationList } from "./conversation-list";
import { NewConversationDialog } from "./new-conversation-dialog";
import { SoundToggle } from "./sound-toggle";
import type { ConversationSummary } from "@/server/messaging/conversation.service";
import "./messenger.css";

/**
 * CHANGE (messaging-ui): collapsible sidebar. The toggle sits next to "new
 * conversation"; collapsing animates the aside to width 0 so the thread owns
 * the full viewport. The inner column keeps its 360px width during the
 * transition (slide, not squish). The re-open toggle lives in the thread
 * header (shared zustand store) and, on the empty state, right here.
 *
 * CHANGE (db-load): the shell is now the messenger's single sync owner.
 * It listens for conversation events on the user's existing private channel
 * and runs ONE fingerprint probe every 30s for every conversation. When a
 * fingerprint moves it invalidates that conversation's thread + call history,
 * so an open thread stays fresh without polling on its own.
 */
export function MessagesAppShell({ children }: { children: React.ReactNode }) {
  const t = useTranslations("messages");
  const { user } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [newOpen, setNewOpen] = useState(false);
  const debouncedSearch = useDebounce(search, 250);

  const collapsed = useSidebarCollapsed();
  const toggleSidebar = useMessengerUI((s) => s.toggleSidebar);

  usePresenceHeartbeat();

  // CHANGE (messaging-sounds): unlock Web Audio on the first user gesture.
  useEffect(() => {
    sound.installUnlock();
  }, []);

  const activeId = useMemo(() => {
    const match = pathname.match(/\/messages\/([^/]+)$/);
    return match ? match[1]! : null;
  }, [pathname]);

  const hasActive = activeId !== null;

  // CHANGE (db-load): no 15s polling. Pusher + the probe below drive updates.
  const { data, isLoading } = useQuery({
    queryKey: ["messages", "conversations"],
    queryFn: () =>
      api.getPage<ConversationSummary>("/messages", { query: { page: 1, pageSize: 50 } }),
    refetchOnWindowFocus: true,
    enabled: Boolean(user),
  });

  const invalidateList = () => {
    void queryClient.invalidateQueries({ queryKey: ["messages", "conversations"] });
  };

  // Instant badge/preview refresh when someone messages us.
  useConversationListChannel(user?.id, invalidateList);

  const conversationIds = useMemo(
    () => (data?.items ?? []).map((c) => c.id),
    [data?.items],
  );

  // Always probe the open thread too, even if it falls outside the first page.
  const probeIds = useMemo(() => {
    const set = new Set(conversationIds);
    if (activeId) set.add(activeId);
    return Array.from(set);
  }, [conversationIds, activeId]);

  useConversationProbe(probeIds, (changedIds) => {
    invalidateList();
    for (const id of changedIds) {
      void queryClient.invalidateQueries({ queryKey: ["messages", "thread", id] });
      void queryClient.invalidateQueries({ queryKey: ["calls", "history", id] });
    }
  });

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
      <aside
        aria-hidden={collapsed}
        className={cn(
          "min-h-0 w-full flex-col border-e bg-card transition-[width] duration-300 ease-out lg:flex lg:shrink-0",
          hasActive ? "hidden lg:flex" : "flex",
          collapsed
            ? "lg:pointer-events-none lg:invisible lg:w-0 lg:overflow-hidden lg:border-e-0"
            : "lg:w-[360px]",
        )}
      >
        <div className="flex h-full min-h-0 w-full flex-col lg:w-[360px]">
          <div className="flex shrink-0 items-center gap-1.5 border-b px-4 py-3">
            <Link
              href="/posts"
              aria-label={t("backToPlatform", { defaultValue: "Back to Harbook" })}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
            >
              <ArrowLeft className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
            </Link>
            <h1 className="flex-1 truncate text-lg font-bold tracking-tight">{t("title")}</h1>
            <SoundToggle className="h-8 w-8" />
            <Button
              size="icon"
              variant="ghost"
              onClick={() => setNewOpen(true)}
              aria-label={t("newConversation")}
              className="h-8 w-8"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
            </Button>
            <Button
              size="icon"
              variant="ghost"
              onClick={toggleSidebar}
              aria-label={t("collapseSidebar", { defaultValue: "Collapse sidebar" })}
              className="hidden h-8 w-8 lg:inline-flex"
            >
              <PanelLeftClose className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
            </Button>
          </div>

          <div className="shrink-0 border-b p-3">
            <div className="relative">
              <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t("search")}
                className="ps-9"
                aria-label={t("search")}
              />
            </div>
          </div>

          <div className="hb-scroll min-h-0 flex-1 overflow-y-auto">
            <ConversationList
              conversations={conversations}
              activeId={activeId}
              viewerId={user.id}
              loading={isLoading}
              onlineIds={onlineIds}
              onSelect={(id) => router.push(`/messages/${id}`)}
            />
          </div>
        </div>
      </aside>

      <main
        className={cn(
          "relative min-h-0 min-w-0 flex-1 flex-col",
          hasActive ? "flex" : "hidden lg:flex",
        )}
      >
        {collapsed && !hasActive && (
          <Button
            variant="outline"
            size="icon"
            onClick={toggleSidebar}
            aria-label={t("expandSidebar", { defaultValue: "Expand sidebar" })}
            className="absolute start-4 top-4 z-10 hidden h-9 w-9 lg:inline-flex"
          >
            <PanelLeftOpen className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
          </Button>
        )}
        {children}
      </main>

      <NewConversationDialog open={newOpen} onOpenChange={setNewOpen} />
    </div>
  );
}