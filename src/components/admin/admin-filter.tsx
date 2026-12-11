"use client";

import { useTranslations } from "next-intl";
import { Search } from "lucide-react";
import { Button, Input } from "@/components/ui";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";

export interface FilterButton {
  key: string;
  label: string;
}

export interface AdminFilterProps {
  search?: {
    value: string;
    placeholder?: string;
    onChange(value: string): void;
  };
  /** Button group (e.g. status filters). */
  buttons?: {
    label?: string;
    items: Array<FilterButton | undefined>;
    active?: string | undefined;
    onChange(key: string | undefined): void;
  };
  /** Dropdown (e.g. role / interval). */
  select?: {
    label: string;
    value: string;
    options: FilterButton[];
    onChange(value: string): void;
    placeholder?: string;
  };
  /** Extra actions rendered at the end. */
  children?: React.ReactNode;
  className?: string;
}

/**
 * Unified filter bar used across every admin list page: search + button
 * group + optional select + action slot. All props are optional so callers
 * can compose only what they need.
 */
export function AdminFilter({ search, buttons, select, children, className }: AdminFilterProps) {
  const tCommon = useTranslations("common");

  return (
    <div className={cn("space-y-3", className)}>
      {(search || select) && (
        <div className="flex flex-wrap items-center gap-2">
          {search && (
            <div className="relative min-w-[220px] flex-1">
              <Search
                className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                value={search.value}
                onChange={(event) => search.onChange(event.target.value)}
                placeholder={search.placeholder ?? tCommon("searchPlaceholder")}
                className="ps-9"
              />
            </div>
          )}
          {select && (
            <Select value={select.value} onValueChange={select.onChange}>
              <SelectTrigger className="w-auto min-w-[160px]">
                <SelectValue placeholder={select.placeholder ?? select.label} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="">{select.placeholder ?? select.label}</SelectItem>
                {select.options.map((option) => (
                  <SelectItem key={option.key} value={option.key}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          {children}
        </div>
      )}

      {buttons && (
        <div className="flex flex-wrap items-center gap-2">
          {buttons.label && (
            <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              {buttons.label}
            </span>
          )}
          {buttons.items.map((item) => {
            const key = item?.key;
            const label = item?.label ?? tCommon("viewAll");
            return (
              <Button
                key={key ?? "all"}
                variant={buttons.active === key ? "default" : "outline"}
                size="sm"
                onClick={() => buttons.onChange(key)}
              >
                {label}
              </Button>
            );
          })}
        </div>
      )}
    </div>
  );
}
