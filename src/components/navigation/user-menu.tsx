"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { useTheme } from "next-themes";
import {
  Banknote,
  BarChart3,
  Bell,
  BookOpen,
  ChevronDown,
  CreditCard,
  ExternalLink,
  FileText,
  Layers,
  LayoutDashboard,
  Library,
  LogOut,
  MessageCircle,
  Moon,
  Newspaper,
  PencilLine,
  Settings,
  Shield,
  Sun,
  TrendingUp,
  User,
  Wallet,
} from "lucide-react";
import { Link, usePathname } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";
import { useAuth } from "@/hooks/use-auth";
import { cn } from "@/lib/utils";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";

/** Roles that have a translation key under `rbac.roles.*`. */
const KNOWN_ROLES = new Set(["ADMIN", "MODERATOR", "AUTHOR", "READER"]);

interface MenuLink {
  href: string;
  label: string;
  icon: typeof User;
  /** Match the pathname exactly instead of by prefix (avoids parent overlap). */
  exact?: boolean;
}

export interface UserMenuProps {
  /** Which edge the drawer slides from. Defaults to the end side. */
  side?: "left" | "right";
}

/**
 * CHANGE (account-drawer): the account menu is now a full side drawer instead
 * of a small dropdown. It groups every member surface (content, social,
 * monetization, insights), exposes theme + locale controls, and keeps the
 * trigger looking like the header account chip so it can drop in place.
 *
 * Notes:
 * - Uses the root translation namespace: the old `userMenu` namespace does not
 *   exist in the message catalog.
 * - `Avatar` takes `name` (not `fallback`), matching the rest of the app.
 */
export function UserMenu({ side = "right" }: UserMenuProps) {
  const t = useTranslations();
  const pathname = usePathname();
  const { user, logout } = useAuth();
  const { resolvedTheme, setTheme } = useTheme();
  const [open, setOpen] = useState(false);

  // Close the drawer whenever the route changes (back/forward included).
  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  if (!user) return null;

  const close = () => setOpen(false);
  const displayName = user.name ?? user.username;
  const roleLabel = KNOWN_ROLES.has(user.roleKey) ? t(`rbac.roles.${user.roleKey}`) : user.roleKey;
  const isAdmin = user.roleKey === "ADMIN" || user.roleKey === "MODERATOR";

  const isActive = (link: MenuLink) =>
    link.exact
      ? pathname === link.href
      : pathname === link.href || pathname.startsWith(`${link.href}/`);

  const sections: Array<{ titleKey: string; items: MenuLink[] }> = [
    {
      titleKey: "navGroups.overview",
      items: [
        { href: "/dashboard", label: t("nav.dashboard"), icon: LayoutDashboard, exact: true },
        { href: "/posts", label: t("nav.feed"), icon: Newspaper, exact: true },
        { href: "/library", label: t("nav.library"), icon: Library },
      ],
    },
    {
      titleKey: "navGroups.content",
      items: [
        { href: "/editor", label: t("nav.editor"), icon: PencilLine },
        { href: "/dashboard/articles", label: t("nav.myArticles"), icon: FileText },
        { href: "/dashboard/books", label: t("nav.myBooks"), icon: BookOpen },
        { href: "/chapters", label: t("nav.chapters"), icon: Layers },
      ],
    },
    {
      titleKey: "navGroups.social",
      items: [
        { href: "/messages", label: t("nav.messages"), icon: MessageCircle },
        { href: "/notifications", label: t("nav.notifications"), icon: Bell },
      ],
    },
    {
      titleKey: "navGroups.monetization",
      items: [
        { href: "/wallet", label: t("nav.wallet"), icon: Wallet, exact: true },
        { href: "/earnings", label: t("nav.earnings"), icon: TrendingUp },
        { href: "/wallet/payouts", label: t("nav.payouts"), icon: Banknote },
        { href: "/subscriptions", label: t("nav.subscriptions"), icon: CreditCard },
      ],
    },
    {
      titleKey: "navGroups.insights",
      items: [{ href: "/analytics", label: t("nav.analytics"), icon: BarChart3 }],
    },
  ];

  const accountLinks: MenuLink[] = [
    { href: "/profile", label: t("nav.profile"), icon: User },
    { href: "/settings", label: t("nav.settings"), icon: Settings },
    ...(isAdmin ? [{ href: "/admin/dashboard", label: t("nav.admin"), icon: Shield }] : []),
  ];

  const renderLink = (link: MenuLink) => {
    const active = isActive(link);
    const Icon = link.icon;
    return (
      <li key={link.href}>
        <Link
          href={link.href}
          onClick={close}
          aria-current={active ? "page" : undefined}
          className={cn(
            "flex items-center gap-2.5 rounded-md px-3 py-2 text-sm transition-colors",
            active
              ? "bg-primary/10 font-medium text-primary"
              : "text-muted-foreground hover:bg-accent hover:text-foreground",
          )}
        >
          <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="truncate">{link.label}</span>
        </Link>
      </li>
    );
  };

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <button
          type="button"
          aria-label={t("nav.profile")}
          aria-expanded={open}
          className="inline-flex h-9 items-center gap-2 rounded-full border bg-card/70 pe-2 ps-1 transition-colors hover:border-[hsl(var(--ink)/0.45)]"
        >
          <Avatar src={user.avatarUrl} name={displayName} size="sm" className="h-7 w-7" />
          <span className="hidden max-w-[110px] truncate text-xs font-medium sm:block">
            {displayName}
          </span>
          <ChevronDown
            className="hidden h-3.5 w-3.5 text-muted-foreground sm:block"
            aria-hidden="true"
          />
        </button>
      </SheetTrigger>

      <SheetContent
        side={side}
        aria-describedby={undefined}
        className="flex w-[320px] flex-col gap-0 p-0 sm:w-[360px]"
      >
        {/* ---------------- Profile header ---------------- */}
        <SheetHeader className="space-y-0 border-b p-0 text-start">
          <div
            className="h-1.5 bg-gradient-to-r from-[hsl(var(--ink))] via-[hsl(var(--amber))] to-[hsl(var(--teal))]"
            aria-hidden="true"
          />
          <div className="space-y-3 p-4">
            <div className="flex items-center gap-3">
              <Avatar src={user.avatarUrl} name={displayName} size="md" className="h-12 w-12" />
              <div className="min-w-0 flex-1">
                <SheetTitle className="truncate text-sm font-semibold">{displayName}</SheetTitle>
                <p className="truncate text-xs text-muted-foreground">@{user.username}</p>
              </div>
              <Badge variant="secondary" className="shrink-0 text-[10px]">
                {roleLabel}
              </Badge>
            </div>

            <p className="truncate text-[11px] text-muted-foreground">{user.email}</p>

            <div className="flex gap-2">
              <Button asChild size="sm" className="flex-1">
                <Link href="/editor" onClick={close}>
                  <PencilLine className="me-1.5 h-3.5 w-3.5" aria-hidden="true" />
                  {t("nav.newDraft")}
                </Link>
              </Button>
              <Button asChild size="sm" variant="outline">
                <Link
                  href={`/authors/${user.username}`}
                  onClick={close}
                  aria-label={t("profile.viewPublic")}
                >
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </Button>
            </div>
          </div>
        </SheetHeader>

        {/* ---------------- Navigation ---------------- */}
        <nav className="flex-1 space-y-4 overflow-y-auto px-3 py-4">
          {sections.map((section) => (
            <div key={section.titleKey}>
              <p className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                {t(section.titleKey)}
              </p>
              <ul className="space-y-0.5">{section.items.map(renderLink)}</ul>
            </div>
          ))}

          <div className="border-t pt-3">
            <p className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              {t("command.account")}
            </p>
            <ul className="space-y-0.5">{accountLinks.map(renderLink)}</ul>
          </div>
        </nav>

        {/* ---------------- Preferences + logout ---------------- */}
        <div className="space-y-3 border-t p-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-muted-foreground">{t("common.theme")}</span>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
              aria-label={t("common.theme")}
            >
              {resolvedTheme === "dark" ? (
                <>
                  <Sun className="me-1.5 h-3.5 w-3.5" aria-hidden="true" />
                  {t("common.light")}
                </>
              ) : (
                <>
                  <Moon className="me-1.5 h-3.5 w-3.5" aria-hidden="true" />
                  {t("common.dark")}
                </>
              )}
            </Button>
          </div>

          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-muted-foreground">
              {t("common.language")}
            </span>
            <div className="flex items-center rounded-full border bg-card/70 p-0.5">
              {routing.locales.map((locale) => (
                <Link
                  key={locale}
                  href={pathname}
                  locale={locale}
                  onClick={close}
                  className="rounded-full px-2.5 py-1 text-[11px] font-semibold uppercase text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                >
                  {locale}
                </Link>
              ))}
            </div>
          </div>

          <Button
            variant="outline"
            className="w-full justify-center text-destructive hover:text-destructive"
            onClick={() => {
              close();
              void logout();
            }}
          >
            <LogOut className="me-1.5 h-4 w-4" aria-hidden="true" />
            {t("nav.logout")}
          </Button>
        </div>
      </SheetContent>
    </Sheet>
  );
}
