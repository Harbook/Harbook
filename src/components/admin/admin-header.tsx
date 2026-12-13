"use client";

import { useTranslations } from "next-intl";
import { useTheme } from "next-themes";
import { ArrowLeft, LogOut, Moon, Sun } from "lucide-react";
import { Link, usePathname } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";
import { useAuth } from "@/hooks/use-auth";
import { Button } from "@/components/ui/button";
import { UserMenu } from "@/components/navigation/user-menu";
import { NotificationBell } from "@/components/notifications/notification-bell";

/**
 * CHANGE (admin-unification): aligned with the public header.
 * - Uses the shared UserMenu (drawer) so the admin shell feels like the rest
 *   of the product.
 * - Adds the live NotificationBell so admins can react to reports, DMCA,
 *   payouts, etc. without leaving the console.
 * - Adds a "Back to site" shortcut so admins can jump to the public timeline.
 */
export function AdminHeader() {
  const t = useTranslations();
  const pathname = usePathname();
  const { user, logout } = useAuth();
  const { resolvedTheme, setTheme } = useTheme();

  if (!user) return null;

  return (
    <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b bg-background/95 px-4 backdrop-blur">
      {/* Mobile logo */}
      <div className="flex items-center gap-2 md:hidden">
        <Link href="/admin/dashboard" aria-label={t("nav.dashboard")}>
          <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary text-sm font-bold text-primary-foreground">
            A
          </span>
        </Link>
        <span className="text-sm font-semibold">{t("admin.dashboard")}</span>
      </div>

      {/* Desktop: user identity */}
      <div className="hidden min-w-0 items-center gap-3 md:flex">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-[hsl(var(--ink))] to-[hsl(var(--teal))] text-sm font-bold text-primary-foreground">
          {(user.name ?? user.username).slice(0, 1).toUpperCase()}
        </div>
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold">
            {user.name ?? user.username}
          </p>
          <p className="truncate text-[11px] text-muted-foreground">
            {t(`rbac.roles.${user.roleKey}`)}
          </p>
        </div>
      </div>

      {/* Actions */}
      <div className="ms-auto flex items-center gap-1">
        <Link
          href="/posts"
          className="hidden h-9 items-center gap-1.5 rounded-md border bg-card/70 px-3 text-xs font-medium text-muted-foreground transition-colors hover:border-[hsl(var(--ink)/0.45)] hover:text-foreground sm:inline-flex"
        >
          <ArrowLeft className="h-3.5 w-3.5 rtl:rotate-180" aria-hidden="true" />
          {t("common.back")}
        </Link>

        <div className="hidden items-center rounded-full border bg-card/70 p-0.5 sm:flex">
          {routing.locales.map((locale) => (
            <Link
              key={locale}
              href={pathname}
              locale={locale}
              className="rounded-full px-2 py-1 text-[11px] font-semibold uppercase text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
            >
              {locale}
            </Link>
          ))}
        </div>

        <Button
          variant="ghost"
          size="icon"
          className="h-9 w-9"
          aria-label={t("common.theme")}
          onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
        >
          {resolvedTheme === "dark" ? (
            <Sun className="h-4 w-4 amber-text" aria-hidden="true" />
          ) : (
            <Moon className="h-4 w-4 ink-text" aria-hidden="true" />
          )}
        </Button>

        <NotificationBell />

        <Button
          variant="ghost"
          size="icon"
          className="h-9 w-9"
          aria-label={t("nav.logout")}
          onClick={() => void logout()}
        >
          <LogOut className="h-4 w-4" />
        </Button>

        {/* The drawer gives admins quick access to profile, settings, logout
            across devices, matching the public shell exactly. */}
        <UserMenu />
      </div>
    </header>
  );
}