"use client";

import { useLocale, useTranslations } from "next-intl";
import { BookOpen, FileText } from "lucide-react";
import { Link } from "@/i18n/navigation";
// import { Avatar, Badge } from "@/components/ui";
import { formatCompact, formatCurrency } from "@/lib/format";
import { Badge } from "../ui/badge";

export interface TopItem {
  id: string;
  type: "ARTICLE" | "BOOK";
  slug: string;
  title: string;
  authorName?: string | null;
  authorUsername?: string | null;
  authorAvatar?: string | null;
  views: number;
  likes: number;
  revenue: number;
  currencyCode: string;
}

export interface TopItemsProps {
  items: TopItem[];
  className?: string;
}

export function TopItems({ items, className }: TopItemsProps) {
  const t = useTranslations("admin");
  const locale = useLocale();

  if (items.length === 0) {
    return (
      <div className="flex h-32 items-center justify-center text-sm text-muted-foreground">
        {t("topContent.empty")}
      </div>
    );
  }

  return (
    <div className={className}>
      <ul className="divide-y">
        {items.slice(0, 10).map((item, index) => {
          const Icon = item.type === "BOOK" ? BookOpen : FileText;
          const href = item.type === "BOOK" ? `/books/${item.slug}` : `/articles/${item.slug}`;

          return (
            <li key={item.id}>
              <Link
                href={href}
                className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-accent"
              >
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-muted text-xs font-bold tabular-nums">
                  {index + 1}
                </span>
                <Icon className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{item.title}</p>
                  {item.authorName && (
                    <p className="truncate text-xs text-muted-foreground">
                      {t("by")} {item.authorName}
                    </p>
                  )}
                </div>
                <div className="flex shrink-0 items-center gap-3 text-xs text-muted-foreground">
                  <Badge variant="outline" className="tabular-nums">
                    {formatCompact(item.views, locale)} views
                  </Badge>
                  {item.revenue > 0 && (
                    <Badge variant="success" className="teal-text tabular-nums">
                      {formatCurrency(item.revenue, item.currencyCode, locale)}
                    </Badge>
                  )}
                </div>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
