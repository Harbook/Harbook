"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Link, usePathname } from "@/i18n/navigation";
import { Menu, X } from "lucide-react";
import { adminNav } from "@/config/navigation";
import { ROLE_PERMISSIONS, hasPermission } from "@/config/permissions";
import { Logo } from "@/components/shared/logo";
import { useAuth } from "@/hooks/use-auth";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";

/**
 * CHANGE (admin-unification): sidebar now collapses into a mobile drawer
 * (matches the public MobileNav), so admins on phones/tablets can still reach
 * every section without horizontal scrolling.
 */
export function AdminSidebar() {
  const t = useTranslations();
  const pathname = usePathname();
  const { user } = useAuth();
  const [open, setOpen] = useState(false);

  if (!user) return null;

  const permissions = ROLE_PERMISSIONS[user.roleKey] ?? [];

  const nav = (
    <>
      <div className="border-b p-4">
        <Link href="/admin/dashboard" onClick={() => setOpen(false)}>
          <Logo />
        </Link>
      </div>
      <nav className="flex-1 space-y-4 overflow-y-auto px-3 py-4">
        {adminNav.map((group) => {
          const items = group.items.filter(
            (item) => !item.permission || hasPermission(permissions, item.permission),
          );
          if (items.length === 0) return null;

          return (
            <div key={group.titleKey}>
              <p className="px-2 pb-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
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
                        onClick={() => setOpen(false)}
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
    </>
  );

  return (
    <>
      {/* Desktop: always-visible sticky sidebar */}
      <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 flex-col border-e bg-background md:flex">
        {nav}
      </aside>

      {/* Mobile trigger */}
      <Button
        variant="ghost"
        size="icon"
        className="fixed start-3 top-3 z-40 h-10 w-10 rounded-full border bg-background shadow-sm md:hidden"
        onClick={() => setOpen(true)}
        aria-label={t("nav.menu")}
      >
        <Menu className="h-4 w-4" aria-hidden="true" />
      </Button>

      {/* Mobile drawer */}
      {open && (
        <div className="fixed inset-0 z-50 md:hidden">
          <div
            className="absolute inset-0 bg-black/60"
            onClick={() => setOpen(false)}
          />
          <aside className="absolute inset-y-0 start-0 flex w-64 flex-col bg-background shadow-xl">
            <div className="flex items-center justify-end px-2 pt-2">
              <Button
                variant="ghost"
                size="icon"
                onClick={() => setOpen(false)}
                aria-label={t("common.close")}
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </Button>
            </div>
            {nav}
          </aside>
        </div>
      )}
    </>
  );
}