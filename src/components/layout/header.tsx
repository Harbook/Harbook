"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { useTheme } from "next-themes";
import { Library, Menu, Moon, Search, Sun, X } from "lucide-react";
import { Link, usePathname } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";
import { publicNav } from "@/config/navigation";
// import { Avatar, Button } from "@/components/ui";
import { Logo } from "@/components/shared/logo";
import { useAuth } from "@/hooks/use-auth";
import { cn } from "@/lib/utils";
import { Button } from "../ui/button";
import { Avatar } from "../ui/avatar";

const IMPLEMENTED = new Set(["/explore", "/articles", "/books"]);

export function Header() {
  const t = useTranslations();
  const pathname = usePathname();
  const { user, status } = useAuth();
  const { resolvedTheme, setTheme } = useTheme();
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 12);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  useEffect(() => {
    document.body.style.overflow = open ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [open]);

  const links = publicNav.filter((item) => IMPLEMENTED.has(item.href));
  const isActive = (href: string) => pathname === href || pathname.startsWith(`${href}/`);

  return (
    <header
      className={cn(
        "fixed inset-x-0 top-0 z-50 transition-all duration-300",
        scrolled
          ? "border-b bg-[hsl(var(--background)/0.88)] backdrop-blur-xl"
          : "border-b border-transparent bg-transparent",
      )}
    >
      <div className="mx-auto flex h-16 max-w-[1400px] items-center gap-3 px-4 sm:px-6">
        <Link href="/" className="flex h-16 shrink-0 items-center" aria-label={t("nav.home")}>
          <Logo />
        </Link>

        <nav className="ms-6 hidden items-center gap-1 lg:flex">
          {links.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className={cn(
                "relative rounded-md px-3 py-2 text-sm font-medium transition-colors",
                isActive(item.href)
                  ? "text-primary"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {t(item.labelKey)}
              {isActive(item.href) && (
                <span className="absolute inset-x-3 -bottom-0.5 h-0.5 rounded-full bg-gradient-to-r from-[hsl(var(--ink))] via-[hsl(var(--amber))] to-[hsl(var(--teal))]" />
              )}
            </Link>
          ))}
        </nav>

        <div className="ms-auto flex items-center gap-1.5">
          <Link
            href="/explore"
            className="hidden h-9 items-center gap-2 rounded-full border bg-card/70 px-3 text-xs text-muted-foreground transition-colors hover:border-[hsl(var(--ink)/0.45)] hover:text-foreground sm:inline-flex"
          >
            <Search className="h-3.5 w-3.5" aria-hidden="true" />
            {t("common.search")}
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
              <Sun className="amber-text h-4 w-4" aria-hidden="true" />
            ) : (
              <Moon className="ink-text h-4 w-4" aria-hidden="true" />
            )}
          </Button>

          {status === "authenticated" && user ? (
            <Link
              href="/dashboard"
              className="inline-flex h-9 items-center gap-2 rounded-full border bg-card/70 pe-3 ps-1 transition-colors hover:border-[hsl(var(--ink)/0.45)]"
            >
              <Avatar
                src={user.avatarUrl}
                name={user.name ?? user.username}
                size="sm"
                className="h-7 w-7"
              />
              <span className="hidden max-w-[110px] truncate text-xs font-medium sm:block">
                {user.name ?? user.username}
              </span>
            </Link>
          ) : (
            <>
              <Link
                href="/login"
                className="hidden h-9 items-center rounded-md px-3 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground sm:inline-flex"
              >
                {t("nav.login")}
              </Link>
              <Link
                href="/register"
                className="inline-flex h-9 items-center gap-1.5 rounded-md bg-primary px-3.5 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90"
              >
                <Library className="h-3.5 w-3.5" aria-hidden="true" />
                {t("nav.register")}
              </Link>
            </>
          )}

          <Button
            variant="ghost"
            size="icon"
            className="h-9 w-9 lg:hidden"
            aria-label={t("nav.home")}
            aria-expanded={open}
            onClick={() => setOpen((value) => !value)}
          >
            {open ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </Button>
        </div>
      </div>

      <div className="rule-line h-px w-full opacity-70" />

      {open && (
        <div className="border-b bg-[hsl(var(--background)/0.97)] backdrop-blur-xl lg:hidden">
          <nav className="mx-auto flex max-w-[1400px] flex-col gap-1 px-4 py-4">
            {links.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  "rounded-md px-3 py-2.5 text-sm font-medium",
                  isActive(item.href) ? "bg-primary/10 text-primary" : "text-muted-foreground",
                )}
              >
                {t(item.labelKey)}
              </Link>
            ))}

            <div className="mt-2 flex items-center gap-2 border-t pt-3">
              {routing.locales.map((locale) => (
                <Link
                  key={locale}
                  href={pathname}
                  locale={locale}
                  className="rounded-full border px-3 py-1 text-xs font-semibold uppercase"
                >
                  {t(`locales.${locale}`)}
                </Link>
              ))}
              {status !== "authenticated" && (
                <Link
                  href="/login"
                  className="ms-auto rounded-md px-3 py-1.5 text-sm font-medium text-primary"
                >
                  {t("nav.login")}
                </Link>
              )}
            </div>
          </nav>
        </div>
      )}
    </header>
  );
}
