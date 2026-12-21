import { FileText } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { EmptyState } from "@/components/shared/empty-state";
import { Skeleton } from "@/components/ui";
import { cn } from "@/lib/utils";
import { ArticleCard, type ArticleCardData } from "./article-card";

export interface ArticleGridProps {
  articles: ArticleCardData[];
  locale: string;
  featureFirst?: boolean;
  className?: string;
}

/**
 * Public article grid. The empty copy is reader-facing: it must never reuse the
 * editor's "no drafts" wording.
 */
export async function ArticleGrid({
  articles,
  locale,
  featureFirst = false,
  className,
}: ArticleGridProps) {
  if (articles.length === 0) {
    const t = await getTranslations("articles");
    return <EmptyState icon={FileText} title={t("empty")} description={t("emptyDesc")} />;
  }

  const [first, ...rest] = articles;

  return (
    <div className={cn("space-y-6", className)}>
      {featureFirst && first && (
        <ArticleCard
          article={first}
          locale={locale}
          variant="feature"
          className="reveal-on-scroll"
        />
      )}

      <div className="grid gap-6 sm:grid-cols-2 xl:grid-cols-3">
        {(featureFirst ? rest : articles).map((article) => (
          <ArticleCard
            key={article.id}
            article={article}
            locale={locale}
            className="reveal-on-scroll"
          />
        ))}
      </div>
    </div>
  );
}

export function ArticleGridSkeleton({ count = 6 }: { count?: number }) {
  return (
    <div className="grid gap-6 sm:grid-cols-2 xl:grid-cols-3">
      {Array.from({ length: count }, (_, index) => (
        <div key={index} className="ink-card space-y-3 p-5">
          <Skeleton className="h-40 w-full rounded-lg" />
          <Skeleton className="h-4 w-24" />
          <Skeleton className="h-6 w-full" />
          <Skeleton className="h-4 w-4/5" />
          <div className="flex items-center gap-2 pt-2">
            <Skeleton className="h-8 w-8 rounded-full" />
            <Skeleton className="h-4 w-28" />
          </div>
        </div>
      ))}
    </div>
  );
}
