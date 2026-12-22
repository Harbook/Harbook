"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "./button";
import { cn } from "@/lib/utils";

export interface PaginationProps {
  page: number;
  totalPages: number;
  onPageChange(page: number): void;
  disabled?: boolean;
  className?: string;
}

function pageWindow(page: number, totalPages: number): number[] {
  const start = Math.max(1, page - 2);
  const end = Math.min(totalPages, start + 4);
  const adjustedStart = Math.max(1, end - 4);
  return Array.from({ length: end - adjustedStart + 1 }, (_, index) => adjustedStart + index);
}

export function Pagination({
  page,
  totalPages,
  onPageChange,
  disabled,
  className,
}: PaginationProps) {
  const t = useTranslations("common");
  if (totalPages <= 1) return null;

  const pages = pageWindow(page, totalPages);

  return (
    <nav
      className={cn("flex items-center justify-center gap-1", className)}
      aria-label="Pagination"
    >
      <Button
        variant="outline"
        size="sm"
        disabled={disabled || page <= 1}
        onClick={() => onPageChange(page - 1)}
      >
        <ChevronLeft className="me-1 h-4 w-4 rtl:rotate-180" aria-hidden="true" />
        {t("previous")}
      </Button>

      {pages.map((value) => (
        <Button
          key={value}
          variant={value === page ? "default" : "ghost"}
          size="sm"
          className="min-w-9"
          disabled={disabled}
          aria-current={value === page ? "page" : undefined}
          onClick={() => onPageChange(value)}
        >
          {value}
        </Button>
      ))}

      <Button
        variant="outline"
        size="sm"
        disabled={disabled || page >= totalPages}
        onClick={() => onPageChange(page + 1)}
      >
        {t("next")}
        <ChevronRight className="ms-1 h-4 w-4 rtl:rotate-180" aria-hidden="true" />
      </Button>
    </nav>
  );
}
