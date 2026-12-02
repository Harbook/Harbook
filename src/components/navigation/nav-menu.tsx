"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Menu } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { useAuth } from "@/hooks/use-auth";
import { Link } from "@/i18n/navigation";

export function NavMenu() {
  const t = useTranslations("nav");
  const { user } = useAuth();
  const [open, setOpen] = useState(false);

  const publicLinks = [
    { href: "/", label: t("home") },
    { href: "/explore", label: t("explore") },
    { href: "/articles", label: t("articles") },
    { href: "/books", label: t("books") },
    { href: "/authors", label: t("authors") },
  ];

  const authLinks = user
    ? [
        { href: "/dashboard", label: t("dashboard") },
        { href: "/library", label: t("library") },
        { href: "/notifications", label: t("notifications") },
        { href: "/profile", label: t("profile") },
        { href: "/settings", label: t("settings") },
      ]
    : [
        { href: "/login", label: t("login") },
        { href: "/register", label: t("register") },
      ];

  const allLinks = [...publicLinks, ...authLinks];

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button variant="ghost" size="icon" className="md:hidden">
          <Menu className="h-5 w-5" />
          <span className="sr-only">{t("menu")}</span>
        </Button>
      </SheetTrigger>
      <SheetContent side="left" className="w-[300px] sm:w-[400px]">
        <SheetHeader>
          <SheetTitle>{t("navigation")}</SheetTitle>
        </SheetHeader>
        <nav className="mt-6 flex flex-col gap-2">
          {allLinks.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className="rounded-lg px-4 py-3 text-sm font-medium transition-colors hover:bg-accent"
              onClick={() => setOpen(false)}
            >
              {link.label}
            </Link>
          ))}
        </nav>
      </SheetContent>
    </Sheet>
  );
}