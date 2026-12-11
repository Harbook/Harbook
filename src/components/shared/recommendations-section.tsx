"use client";

import { useQuery } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { api } from "@/lib/api-client";
import { RecommendationCarousel } from "./recommendation-carousel";
import { ArticleCard, type ArticleCardData } from "@/components/articles/article-card";
import { BookCard, type BookCardData } from "@/components/books/book-card";

interface RecommendationsSectionProps {
  type: "article" | "book";
  contentId: string;
  locale: string;
}

export function RecommendationsSection({
  type,
  contentId,
  locale,
}: RecommendationsSectionProps) {
  const t = useTranslations("common");

  const { data } = useQuery({
    queryKey: ["recommendations", type, contentId],
    queryFn: () =>
      api
        .get<{ recommendations: (ArticleCardData | BookCardData)[] }>(
          "/recommendations",
          { query: { type, id: contentId, limit: 12 } },
        )
        .then((res) => res.recommendations),
    staleTime: 5 * 60 * 1000, // 5 minutes
  });

  if (!data || data.length === 0) {
    return null;
  }

  const title = type === "article" 
    ? t("similarArticles") 
    : t("similarBooks");

  const subtitle = type === "article"
    ? t("similarArticlesDesc")
    : t("similarBooksDesc");

  return (
    <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
      <RecommendationCarousel title={title} subtitle={subtitle}>
        {data.map((item) =>
          type === "article" ? (
            <ArticleCard
              key={item.id}
              article={item as ArticleCardData}
              locale={locale}
            />
          ) : (
            <BookCard
              key={item.id}
              book={item as BookCardData}
              locale={locale}
            />
          ),
        )}
      </RecommendationCarousel>
    </div>
  );
}