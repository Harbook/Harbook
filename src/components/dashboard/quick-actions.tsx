"use client";

import { useMutation } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { BookOpen, FileText, Library, Store, Wallet } from "lucide-react";
import { Link, useRouter } from "@/i18n/navigation";
import { api, ApiClientError } from "@/lib/api-client";
// import { Card, CardContent } from "@/components/ui";
import { Card, CardContent } from "@/components/ui/card";
// import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";

export function QuickActions() {
  const t = useTranslations("dashboard");
  const tEditor = useTranslations("editor");
  const tErrors = useTranslations("errors");
  const router = useRouter();
  const toast = useToast();

  const createDraft = useMutation({
    mutationFn: (type: "ARTICLE" | "BOOK") =>
      api.post<{ draft: { id: string } }>("/editor/drafts", { type, title: tEditor("untitled") }),
    onSuccess: (result) => router.push(`/editor/${result.draft.id}`),
    onError: (error) =>
      toast.error(tErrors("generic"), error instanceof ApiClientError ? error.message : undefined),
  });

  const actions = [
    {
      key: "article",
      label: t("writeArticle"),
      description: t("writeArticleDesc"),
      icon: FileText,
      tone: "from-[hsl(var(--ink)/0.18)] to-[hsl(var(--ink)/0.04)]",
      onClick: () => createDraft.mutate("ARTICLE"),
      pending: createDraft.isPending && createDraft.variables === "ARTICLE",
    },
    {
      key: "book",
      label: t("startBook"),
      description: t("startBookDesc"),
      icon: BookOpen,
      tone: "from-[hsl(var(--teal)/0.18)] to-[hsl(var(--teal)/0.04)]",
      onClick: () => createDraft.mutate("BOOK"),
      pending: createDraft.isPending && createDraft.variables === "BOOK",
    },
  ];

  const links = [
    { href: "/marketplace", label: t("manageListings"), icon: Store },
    { href: "/wallet", label: t("viewWallet"), icon: Wallet },
    { href: "/library", label: t("myLibrary"), icon: Library },
  ];

  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        {actions.map((action) => {
          const Icon = action.icon;
          return (
            <button
              key={action.key}
              type="button"
              onClick={action.onClick}
              disabled={createDraft.isPending}
              className={cn(
                "ink-card ink-card-hover grain group relative overflow-hidden p-5 text-start",
                "disabled:pointer-events-none disabled:opacity-60",
              )}
            >
              <span
                className={cn("absolute inset-0 bg-gradient-to-br opacity-80", action.tone)}
                aria-hidden="true"
              />
              <span className="relative flex items-start gap-3">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-background/70 backdrop-blur">
                  <Icon
                    className={cn("h-5 w-5", action.pending && "animate-pulse")}
                    aria-hidden="true"
                  />
                </span>
                <span className="min-w-0">
                  <span className="block text-base font-semibold tracking-tight">
                    {action.label}
                  </span>
                  <span className="mt-0.5 block text-xs leading-6 text-muted-foreground">
                    {action.description}
                  </span>
                </span>
              </span>
            </button>
          );
        })}
      </div>

      <Card>
        <CardContent className="flex flex-wrap gap-2 p-4">
          {links.map((link) => {
            const Icon = link.icon;
            return (
              <Link
                key={link.href}
                href={link.href}
                className="inline-flex items-center gap-2 rounded-lg border px-3.5 py-2 text-sm font-medium transition-colors hover:bg-accent"
              >
                <Icon className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                {link.label}
              </Link>
            );
          })}
        </CardContent>
      </Card>
    </div>
  );
}
