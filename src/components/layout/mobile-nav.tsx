"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { usePathname, Link } from "@/i18n/navigation";
import { Menu, X } from "lucide-react";
import { dashboardNav } from "@/config/navigation";
import { useAuth } from "@/hooks/use-auth";
import { hasPermission } from "@/config/permissions";
// import { Button } from "@/components/ui";
import { Logo } from "@/components/shared/logo";
import { cn } from "@/lib/utils";
import { Button } from "../ui/button";

/**
 * Mobile navigation drawer.
 * Renders as a slide-out panel on small screens, hidden on desktop.
 */
export function MobileNav() {
  const [open, setOpen] = useState(false);
  const t = useTranslations();
  const pathname = usePathname();
  const { user } = useAuth();

  if (!user) return null;

  const permissions = user.roleKey === "ADMIN" ? ["*"] : [];

  return (
    <>
      {/* Trigger button */}
      <Button
        variant="ghost"
        size="icon"
        className="md:hidden"
        onClick={() => setOpen(true)}
        aria-label="Open menu"
      >
        <Menu className="h-5 w-5" />
      </Button>

      {/* Drawer */}
      {open && (
        <div className="fixed inset-0 z-50 md:hidden">
          {/* Backdrop */}
          <div className="absolute inset-0 bg-black/60" onClick={() => setOpen(false)} />

          {/* Panel */}
          <div className="absolute inset-y-0 start-0 w-64 bg-background shadow-xl">
            <div className="flex items-center justify-between border-b p-4">
              <Logo />
              <Button
                variant="ghost"
                size="icon"
                onClick={() => setOpen(false)}
                aria-label="Close menu"
              >
                <X className="h-5 w-5" />
              </Button>
            </div>

            <nav className="space-y-4 overflow-y-auto px-3 py-4">
              {dashboardNav.map((group) => {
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
                              {Icon && <Icon className="h-4 w-4 shrink-0" />}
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
          </div>
        </div>
      )}
    </>
  );
}
