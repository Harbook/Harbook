"use client";

import { useTranslations } from "next-intl";
import { Link, usePathname } from "@/i18n/navigation";
import { adminNav } from "@/config/navigation";
import { ROLE_PERMISSIONS } from "@/config/permissions";
import { Logo } from "@/components/shared/logo";
import { useAuth } from "@/hooks/use-auth";
import { hasPermission } from "@/config/permissions";
import { cn } from "@/lib/utils";

export function AdminSidebar() {
  const t = useTranslations();
  const pathname = usePathname();
  const { user } = useAuth();

  if (!user) return null;

  const permissions = ROLE_PERMISSIONS[user.roleKey] ?? [];

  return (
    <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 flex-col border-e bg-background md:flex">
      <div className="p-4">
        <Link href="/admin/dashboard">
          <Logo />
        </Link>
      </div>
      <nav className="flex-1 space-y-4 overflow-y-auto px-3 pb-4">
        {adminNav.map((group) => {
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
  );
}
