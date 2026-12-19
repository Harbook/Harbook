"use client";

import { useEffect, useState } from "react";
import { useRouter } from "@/i18n/navigation";
import { useTranslations } from "next-intl";
import {
  Search,
  FileText,
  BookOpen,
  Settings,
  User,
  LogOut,
  LayoutDashboard,
  Library,
  Bell,
} from "lucide-react";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from "@/components/ui/command";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { useAuth } from "@/hooks/use-auth";

interface CommandAction {
  id: string;
  label: string;
  icon?: React.ReactNode;
  action: () => void;
  keywords?: string[];
}

export function CommandPalette() {
  const t = useTranslations("command");
  const router = useRouter();
  const { user, logout } = useAuth();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.key === "k" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        setOpen((prev) => !prev);
      }
    };

    document.addEventListener("keydown", down);
    return () => document.removeEventListener("keydown", down);
  }, []);

  const commands: CommandAction[] = [
    {
      id: "home",
      label: t("home"),
      icon: <LayoutDashboard className="h-4 w-4" />,
      action: () => router.push("/"),
      keywords: ["dashboard", "main", "home"],
    },
    {
      id: "explore",
      label: t("explore"),
      icon: <Search className="h-4 w-4" />,
      action: () => router.push("/explore"),
      keywords: ["search", "browse", "discover"],
    },
    {
      id: "articles",
      label: t("articles"),
      icon: <FileText className="h-4 w-4" />,
      action: () => router.push("/articles"),
    },
    {
      id: "books",
      label: t("books"),
      icon: <BookOpen className="h-4 w-4" />,
      action: () => router.push("/books"),
    },
  ];

  if (user) {
    commands.push(
      {
        id: "dashboard",
        label: t("dashboard"),
        icon: <LayoutDashboard className="h-4 w-4" />,
        action: () => router.push("/dashboard"),
      },
      {
        id: "library",
        label: t("library"),
        icon: <Library className="h-4 w-4" />,
        action: () => router.push("/library"),
      },
      {
        id: "notifications",
        label: t("notifications"),
        icon: <Bell className="h-4 w-4" />,
        action: () => router.push("/notifications"),
      },
      {
        id: "profile",
        label: t("profile"),
        icon: <User className="h-4 w-4" />,
        action: () => router.push("/profile"),
      },
      {
        id: "settings",
        label: t("settings"),
        icon: <Settings className="h-4 w-4" />,
        action: () => router.push("/settings"),
      },
      {
        id: "logout",
        label: t("logout"),
        icon: <LogOut className="h-4 w-4" />,
        action: () => logout(),
      },
    );
  }

  const handleSelect = (action: () => void) => {
    action();
    setOpen(false);
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="overflow-hidden p-0 shadow-lg sm:max-w-[550px]">
        <Command className="[&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:font-medium [&_[cmdk-group-heading]]:text-muted-foreground [&_[cmdk-group]:not([hidden])_~[cmdk-group]]:pt-0 [&_[cmdk-group]]:px-2 [&_[cmdk-input-wrapper]_svg]:h-5 [&_[cmdk-input-wrapper]_svg]:w-5 [&_[cmdk-input]]:h-12 [&_[cmdk-item]]:px-2 [&_[cmdk-item]]:py-3 [&_[cmdk-item]_svg]:h-5 [&_[cmdk-item]_svg]:w-5">
          <CommandInput placeholder={t("searchPlaceholder")} />
          <CommandList>
            <CommandEmpty>{t("noResults")}</CommandEmpty>
            <CommandGroup heading={t("navigation")}>
              {commands.map((command) => (
                <CommandItem
                  key={command.id}
                  onSelect={() => handleSelect(command.action)}
                  keywords={command.keywords}
                >
                  {command.icon}
                  <span className="ms-2">{command.label}</span>
                </CommandItem>
              ))}
            </CommandGroup>
            {user && (
              <>
                <CommandSeparator />
                <CommandGroup heading={t("account")}>
                  <CommandItem onSelect={() => handleSelect(() => logout())}>
                    <LogOut className="h-4 w-4" />
                    <span className="ms-2">{t("logout")}</span>
                  </CommandItem>
                </CommandGroup>
              </>
            )}
          </CommandList>
        </Command>
      </DialogContent>
    </Dialog>
  );
}
