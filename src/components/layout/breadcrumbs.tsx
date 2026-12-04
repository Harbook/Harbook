"use client";

import { usePathname } from "@/i18n/navigation";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { ChevronRight, Home } from "lucide-react";
import { cn } from "@/lib/utils";

interface Breadcrumb {
  label: string;
  href: string | null;
}

const LABEL_MAP: Record<string, string> = {
  dashboard: "nav.dashboard",
  editor: "nav.editor",
  articles: "nav.articles",
  books: "nav.books",
  chapters: "nav.chapters",
  analytics: "nav.analytics",
  earnings: "nav.earnings",
  wallet: "nav.wallet",
  payouts: "nav.payouts",
  ledger: "nav.ledger",
  marketplace: "nav.marketplace",
  messages: "nav.messages",
  notifications: "nav.notifications",
  library: "nav.library",
  subscriptions: "nav.subscriptions",
  settings: "nav.settings",
  profile: "nav.profile",
  admin: "nav.admin",
  explore: "nav.explore",
  search: "nav.search" as never,
  categories: "nav.categories",
  authors: "nav.authors",
  pricing: "nav.pricing",
  feed: "nav.feed",
};

/**
 * Auto-generated breadcrumbs from the current URL path.
 * Renders a Home icon + each non-locale segment, with the last one plain text.
 */
export function Breadcrumbs({ className }: { className?: string }) {
  const t = useTranslations();
  const pathname = usePathname();
  const segments = pathname.split("/").filter(Boolean).slice(1); // drop locale

  if (segments.length === 0) return null;

  const crumbs: Breadcrumb[] = segments.map((segment, index) => {
    const isLast = index === segments.length - 1;
    const href = isLast ? null : "/" + segments.slice(0, index + 1).join("/");
    const labelKey = LABEL_MAP[segment];
    const label = labelKey ? (t(labelKey as never) as string) : segment.replace(/-/g, " ");
    return { label, href };
  });

  return (
    <nav
      aria-label="Breadcrumb"
      className={cn("flex items-center gap-1 text-xs text-muted-foreground", className)}
    >
      <Link href="/" className="flex items-center gap-1 hover:text-foreground">
        <Home className="h-3.5 w-3.5" aria-hidden="true" />
        <span className="sr-only">{t("nav.home")}</span>
      </Link>
      {crumbs.map((crumb, index) => (
        <span key={index} className="flex items-center gap-1">
          <ChevronRight className="h-3 w-3 rtl:rotate-180" aria-hidden="true" />
          {crumb.href ? (
            <Link href={crumb.href} className="capitalize hover:text-foreground">
              {crumb.label}
            </Link>
          ) : (
            <span className="capitalize text-foreground">{crumb.label}</span>
          )}
        </span>
      ))}
    </nav>
  );
}
