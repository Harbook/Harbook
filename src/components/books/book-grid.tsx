"use client";

import { useTranslations } from "next-intl";
import { useLocale } from "next-intl";
import { BookOpen } from "lucide-react";
import { BookCard, type BookCardData } from "./book-card";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

interface BookGridProps {
  books: BookCardData[];
  loading?: boolean;
}

export function BookGrid({ books, loading = false }: BookGridProps) {
  const t = useTranslations("books");
  const locale = useLocale();

  if (loading) {
    return (
      <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 6 }).map((_, i) => (
          <Card key={i}>
            <CardContent className="p-4">
              <Skeleton className="aspect-[2/3] w-full" />
              <div className="mt-4 space-y-2">
                <Skeleton className="h-4 w-3/4" />
                <Skeleton className="h-4 w-1/2" />
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    );
  }

  if (books.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-12 text-center">
        <BookOpen className="h-12 w-12 text-muted-foreground" />
        <p className="mt-4 text-lg font-medium">{t("noBooks")}</p>
        <p className="mt-2 text-sm text-muted-foreground">{t("noBooksDesc")}</p>
      </div>
    );
  }

  return (
    <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
      {books.map((book) => (
        <BookCard key={book.id} book={book} locale={locale} />
      ))}
    </div>
  );
}
