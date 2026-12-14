"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import {
  Bell,
  BookOpen,
  Compass,
  FileText,
  Home,
  LayoutDashboard,
  Library,
  LogIn,
  Menu,
  Newspaper,
  Settings,
  User,
  UserPlus,
  Users,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Avatar } from "@/components/ui/avatar";
import { useAuth } from "@/hooks/use-auth";
import { Link, usePathname } from "@/i18n/navigation";
import { cn } from "@/lib/utils";

interface NavLink {
  href: string;
  label: string;
  icon: typeof Home;
  exact?: boolean;
}

export function NavMenu() {
  const t = useTranslations("nav");
  const tRoot = useTranslations();
  const { user } = useAuth();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);

  // CHANGE: close on route change so back/forward never leaves a stale drawer.
  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  const publicLinks: NavLink[] = [
    { href: "/", label: t("home"), icon: Home, exact: true },
    // CHANGE (social-home): expose the public posts timeline.
    { href: "/posts", label: t("feed"), icon: Newspaper, exact: true },
    { href: "/explore", label: t("explore"), icon: Compass },
    { href: "/articles", label: t("articles"), icon: FileText },
    { href: "/books", label: t("books"), icon: BookOpen },
    { href: "/authors", label: t("authors"), icon: Users },
  ];

  const authLinks: NavLink[] = user
    ? [
        { href: "/dashboard", label: t("dashboard"), icon: LayoutDashboard, exact: true },
        { href: "/library", label: t("library"), icon: Library },
        { href: "/notifications", label: t("notifications"), icon: Bell },
        { href: "/profile", label: t("profile"), icon: User },
        { href: "/settings", label: t("settings"), icon: Settings },
      ]
    : [
        { href: "/login", label: t("login"), icon: LogIn },
        { href: "/register", label: t("register"), icon: UserPlus },
      ];

  const isActive = (link: NavLink) =>
    link.exact
      ? pathname === link.href
      : pathname === link.href || pathname.startsWith(`${link.href}/`);

  const renderLink = (link: NavLink) => {
    const active = isActive(link);
    const Icon = link.icon;
    return (
      <Link
        key={link.href}
        href={link.href}
        onClick={() => setOpen(false)}
        aria-current={active ? "page" : undefined}
        className={cn(
          "flex items-center gap-2.5 rounded-lg px-4 py-3 text-sm font-medium transition-colors",
          active
            ? "bg-primary/10 text-primary"
            : "text-muted-foreground hover:bg-accent hover:text-foreground",
        )}
      >
        <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span className="truncate">{link.label}</span>
      </Link>
    );
  };

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button variant="ghost" size="icon" className="md:hidden">
          <Menu className="h-5 w-5" />
          <span className="sr-only">{t("menu")}</span>
        </Button>
      </SheetTrigger>

      {/* CHANGE: `nav.navigation` doesn't exist; use the existing `menu` key. */}
      <SheetContent side="left" aria-describedby={undefined} className="w-[300px] p-0 sm:w-[380px]">
        <SheetHeader className="border-b p-4 text-start">
          <SheetTitle className="text-base">{t("menu")}</SheetTitle>
        </SheetHeader>

        <div className="flex-1 space-y-4 overflow-y-auto p-3">
          {user && (
            <Link
              href="/profile"
              onClick={() => setOpen(false)}
              className="flex items-center gap-3 rounded-lg border bg-card/60 p-3 transition-colors hover:bg-accent"
            >
              <Avatar src={user.avatarUrl} name={user.name ?? user.username} size="sm" />
              <div className="min-w-0">
                <p className="truncate text-sm font-medium">{user.name ?? user.username}</p>
                <p className="truncate text-xs text-muted-foreground">@{user.username}</p>
              </div>
            </Link>
          )}

          <nav className="flex flex-col gap-1">{publicLinks.map(renderLink)}</nav>

          <div className="border-t pt-3">
            <p className="px-4 pb-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              {tRoot("command.account")}
            </p>
            <nav className="flex flex-col gap-1">{authLinks.map(renderLink)}</nav>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}
