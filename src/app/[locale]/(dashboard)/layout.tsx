"use client";

import type { ReactNode } from "react";
import { useTranslations } from "next-intl";
import { useTheme } from "next-themes";
import { LogOut, Moon, Sun } from "lucide-react";
import { Link, usePathname } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";
import { dashboardNav } from "@/config/navigation";
import { ROLE_PERMISSIONS, hasPermission } from "@/config/permissions";
// import { Avatar, Button, Spinner } from "@/components/ui";
import { Logo } from "@/components/shared/logo";
import { useAuth, useRequireAuth } from "@/hooks/use-auth";
import { cn } from "@/lib/utils";
import { Spinner } from "@/components/ui/spinner";
import { AvatarWithShield } from "@/components/shared/avatar-with-shield";
import { Button } from "@/components/ui/button";

/**
 * Interim dashboard shell (fully functional).
 * Upgraded to the full Sidebar/Header/MobileNav components in the UI batch.
 */
export default function DashboardLayout({ children }: { children: ReactNode }) {
  const status = useRequireAuth();
  const { user, logout } = useAuth();
  const t = useTranslations();
  const pathname = usePathname();
  const { resolvedTheme, setTheme } = useTheme();

  if (status !== "authenticated" || !user) {
    return (
      <div className="flex min-h-dvh items-center justify-center">
        <Spinner size="lg" />
      </div>
    );
  }

  // Unknown or newly added roles must not break the shell.
  const permissions = ROLE_PERMISSIONS[user.roleKey] ?? [];

  return (
    <div className="flex min-h-dvh bg-muted/20">
      <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 flex-col border-e bg-background md:flex">
        <div className="p-4">
          <Link href="/dashboard">
            <Logo />
          </Link>
        </div>
        <nav className="flex-1 space-y-4 overflow-y-auto px-3 pb-4">
          {dashboardNav.map((group) => {
            const items = group.items.filter(
              (item) => !item.permission || hasPermission(permissions, item.permission),
            );
            if (items.length === 0) return null;

            return (
              <div key={group.titleKey}>
                <p className="px-2 pb-1 text-xs font-semibold uppercase text-muted-foreground">
                  {t(group.titleKey)}
                </p>
                <ul className="space-y-0.5">
                  {items.map((item) => {
                    const active = item.exact
                      ? pathname === item.href
                      : pathname.startsWith(item.href);
                    const Icon = item.icon;
                    return (
                      <li key={item.href}>
                        <Link
                          href={item.href}
                          className={cn(
                            "flex items-center gap-2 rounded-md px-2 py-2 text-sm transition-colors",
                            active
                              ? "bg-primary/10 font-medium text-primary"
                              : "text-muted-foreground hover:bg-accent hover:text-foreground",
                          )}
                        >
                          {Icon && <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />}
                          {t(item.labelKey)}
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </div>
            );
          })}
        </nav>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b bg-background/95 px-4 backdrop-blur">
          <div className="flex items-center gap-2 md:hidden">
            <Link href="/dashboard">
              <Logo showText={false} />
            </Link>
          </div>

          <div className="hidden min-w-0 items-center gap-2 md:flex">
            <AvatarWithShield
              src={user.avatarUrl}
              name={user.name ?? user.username}
              size="sm"
              isSecure={user.twoFactorEnabled}
            />
            <span className="truncate text-sm font-medium">{user.name ?? user.username}</span>
          </div>

          <div className="flex items-center gap-1">
            {routing.locales.map((locale) => (
              <Link
                key={locale}
                href={pathname}
                locale={locale}
                className="rounded px-2 py-1 text-xs font-medium text-muted-foreground hover:bg-accent hover:text-foreground"
              >
                {t(`locales.${locale}`)}
              </Link>
            ))}
            <Button
              variant="ghost"
              size="icon"
              aria-label={t("common.theme")}
              onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
            >
              {resolvedTheme === "dark" ? (
                <Sun className="h-4 w-4" />
              ) : (
                <Moon className="h-4 w-4" />
              )}
            </Button>
            <Button
              variant="ghost"
              size="icon"
              aria-label={t("nav.logout")}
              onClick={() => void logout()}
            >
              <LogOut className="h-4 w-4" />
            </Button>
          </div>
        </header>

        <nav className="no-scrollbar flex gap-1 overflow-x-auto border-b bg-background px-3 py-2 md:hidden">
          {dashboardNav
            .flatMap((group) => group.items)
            .filter((item) => !item.permission || hasPermission(permissions, item.permission))
            .slice(0, 8)
            .map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  "whitespace-nowrap rounded-md px-3 py-1.5 text-xs",
                  pathname.startsWith(item.href)
                    ? "bg-primary/10 font-medium text-primary"
                    : "text-muted-foreground",
                )}
              >
                {t(item.labelKey)}
              </Link>
            ))}
        </nav>

        <main className="min-w-0 flex-1 p-4 md:p-8">{children}</main>
      </div>
    </div>
  );
}
