"use client";

import { useTranslations } from "next-intl";
import { Calendar, Clock, FileText, Star } from "lucide-react";
import { Badge } from "@/components/ui";
import { formatDate } from "@/lib/format";

interface BookMetaProps {
  book: {
    id: string;
    publishedAt: string;
    pageCount: number;
    readingTime: number;
    rating: number;
    categories: { id: string; name: string }[];
  };
}

export function BookMeta({ book }: BookMetaProps) {
  const t = useTranslations("books");

  return (
    <div className="flex flex-wrap gap-4 text-sm text-muted-foreground">
      <div className="flex items-center gap-1.5">
        <Calendar className="h-4 w-4" />
        <span>{formatDate(book.publishedAt)}</span>
      </div>
      <div className="flex items-center gap-1.5">
        <FileText className="h-4 w-4" />
        <span>
          {book.pageCount} {t("pages")}
        </span>
      </div>
      <div className="flex items-center gap-1.5">
        <Clock className="h-4 w-4" />
        <span>
          {book.readingTime} {t("minRead")}
        </span>
      </div>
      {book.rating > 0 && (
        <div className="flex items-center gap-1.5">
          <Star className="h-4 w-4 fill-warning text-warning" />
          <span>{book.rating.toFixed(1)}</span>
        </div>
      )}
      {book.categories.map((category: { id: string; name: string }) => (
        <Badge key={category.id} variant="secondary">
          {category.name}
        </Badge>
      ))}
    </div>
  );
}
