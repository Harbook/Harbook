"use client";

import { useTranslations } from "next-intl";
import { useTheme } from "next-themes";
import { LogOut, Moon, Sun } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/use-auth";
import { usePathname } from "@/i18n/navigation";
import { Logo } from "../shared/logo";

export function AdminHeader() {
  const t = useTranslations();
  const pathname = usePathname();
  const { user, logout } = useAuth();
  const { resolvedTheme, setTheme } = useTheme();

  if (!user) return null;

  return (
    <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b bg-background/95 px-4 backdrop-blur">
      <div className="flex items-center gap-2 md:hidden">
        <Link href="/admin/dashboard">
          <Logo showText={false} />
        </Link>
      </div>

      <div className="hidden min-w-0 items-center gap-2 md:flex">
        <Avatar src={user.avatarUrl} name={user.name ?? user.username} size="sm" />
        <span className="truncate text-sm font-medium">{user.name ?? user.username}</span>
        <span className="rounded bg-secondary px-2 py-0.5 text-xs font-semibold">
          {user.roleKey}
        </span>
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
          {resolvedTheme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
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
  );
}
