"use client";

import { useLocale, useTranslations } from "next-intl";
import { BookOpen, FileText } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { Badge, Card, CardContent } from "@/components/ui";
import { formatCompact } from "@/lib/format";

export interface CategoryData {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  coverImageUrl: string | null;
  articleCount: number;
  bookCount: number;
}

export interface CategoryCardProps {
  category: CategoryData;
}

export function CategoryCard({ category }: CategoryCardProps) {
  const t = useTranslations();
  const locale = useLocale();
  const total = category.articleCount + category.bookCount;

  return (
    <Link href={`/categories/${category.slug}`} className="group block">
      <Card className="ink-card ink-card-hover grain h-full overflow-hidden">
        {category.coverImageUrl ? (
          <div
            className="h-32 w-full bg-cover bg-center transition-transform duration-500 group-hover:scale-105"
            style={{ backgroundImage: `url(${category.coverImageUrl})` }}
          />
        ) : (
          <div className="aurora flex h-32 w-full items-center justify-center">
            <BookOpen className="ink-text h-10 w-10" aria-hidden="true" />
          </div>
        )}

        <CardContent className="space-y-3 p-5">
          <h3 className="text-base font-semibold tracking-tight transition-colors group-hover:text-primary">
            {category.name}
          </h3>

          {category.description && (
            <p className="line-clamp-2 text-sm leading-6 text-muted-foreground">
              {category.description}
            </p>
          )}

          <div className="flex flex-wrap gap-2">
            <Badge variant="outline" className="gap-1 text-[10px] tabular-nums">
              <FileText className="h-3 w-3" aria-hidden="true" />
              {formatCompact(category.articleCount, locale)}
            </Badge>

            <Badge variant="outline" className="gap-1 text-[10px] tabular-nums">
              <BookOpen className="h-3 w-3" aria-hidden="true" />
              {formatCompact(category.bookCount, locale)}
            </Badge>

            <Badge variant="outline" className="text-[10px] tabular-nums">
              {formatCompact(total, locale)} {t("common.total")}
            </Badge>
          </div>
        </CardContent>
      </Card>
    </Link>
  );
}
