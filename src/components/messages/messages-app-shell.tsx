"use client";

import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { Plus, Search } from "lucide-react";
import { api } from "@/lib/api-client";
import { useAuth } from "@/hooks/use-auth";
import { useDebounce } from "@/hooks/use-debounce";
import { usePathname, useRouter } from "@/i18n/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { ConversationList } from "./conversation-list";
import { NewConversationDialog } from "./new-conversation-dialog";
import type { ConversationSummary } from "@/server/messaging/conversation.service";

/**
 * Shared shell for /messages and /messages/[conversationId].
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
    <div className="mx-auto max-w-[1400px]">
      <div className="flex h-[calc(100dvh-8rem)] min-h-[500px] overflow-hidden rounded-xl border bg-card shadow-sm lg:grid lg:grid-cols-[340px_minmax(0,1fr)]">
        {/* Sidebar */}
        <aside
          className={cn(
            "min-h-0 flex-col border-e bg-card",
            hasActive ? "hidden lg:flex" : "flex",
          )}
        >
          <div className="flex shrink-0 items-center justify-between gap-2 border-b px-4 py-3">
            <h1 className="text-lg font-bold tracking-tight">{t("title")}</h1>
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
              onSelect={(id) => router.push(`/messages/${id}`)}
            />
          </div>
        </aside>

        {/* Main content (children = empty state OR thread) */}
        <main
          className={cn(
            "min-h-0 flex-col",
            hasActive ? "flex" : "hidden lg:flex",
          )}
        >
          {children}
        </main>
      </div>

      <NewConversationDialog open={newOpen} onOpenChange={setNewOpen} />
    </div>
  );
}