"use client";

import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api-client";

export interface FeedArticleCard {
  id: string;
  slug: string;
  title: string;
  excerpt: string | null;
  coverImageUrl: string | null;
  authorUsername: string;
  authorName: string | null;
  authorAvatarUrl: string | null;
  wordCount: number;
  likeCount: number;
  publishedAt: string;
}

export interface FeedBookCard {
  id: string;
  slug: string;
  title: string;
  description: string | null;
  coverImageUrl: string | null;
  authorUsername: string;
  authorName: string | null;
  authorAvatarUrl: string | null;
  chapterCount: number;
  likeCount: number;
  publishedAt: string;
}

const ARTICLES_KEY = ["feed", "recommended-articles"] as const;
const BOOKS_KEY = ["feed", "recommended-books"] as const;

/**
 * Fetches a small pool of recently published articles for feed interleaving.
 * The backend returns a randomised subset to keep the timeline fresh.
 */
export function useFeedArticles(enabled = true) {
  return useQuery({
    queryKey: ARTICLES_KEY,
    queryFn: () =>
      api
        .getPage<FeedArticleCard>("/articles", {
          query: { pageSize: 6, sort: "recent" },
        })
        .then((data) => data.items),
    enabled,
    staleTime: 2 * 60_000,
  });
}

export function useFeedBooks(enabled = true) {
  return useQuery({
    queryKey: BOOKS_KEY,
    queryFn: () =>
      api
        .getPage<FeedBookCard>("/books", {
          query: { pageSize: 6, sort: "recent" },
        })
        .then((data) => data.items),
    enabled,
    staleTime: 2 * 60_000,
  });
}
