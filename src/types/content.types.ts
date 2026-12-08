export type ContentStatus = "DRAFT" | "PUBLISHED" | "UNPUBLISHED" | "ARCHIVED" | "DELETED";
export type AccessTier = "FREE" | "PAID" | "SUBSCRIBERS";
export type TargetType =
  "ARTICLE" | "BOOK" | "CHAPTER" | "POST" | "COMMENT" | "USER" | "PRODUCT" | "DRAFT";

export interface ArticleSummary {
  id: string;
  slug: string;
  title: string;
  excerpt: string | null;
  coverImageUrl: string | null;
  status: ContentStatus;
  access: AccessTier;
  priceCents: number;
  currencyCode: string;
  wordCount: number;
  readingMinutes: number;
  viewCount: number;
  likeCount: number;
  commentCount: number;
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
  author: AuthorSummary;
  category: CategorySummary | null;
  tags: TagSummary[];
}

export interface BookSummary {
  id: string;
  slug: string;
  title: string;
  subtitle: string | null;
  description: string | null;
  coverImageUrl: string | null;
  status: ContentStatus;
  access: AccessTier;
  priceCents: number;
  currencyCode: string;
  wordCount: number;
  pageCount: number | null;
  viewCount: number;
  likeCount: number;
  commentCount: number;
  ratingAvg: number;
  ratingCount: number;
  chapterCount: number;
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
  author: AuthorSummary;
  category: CategorySummary | null;
  tags: TagSummary[];
}

export interface ChapterSummary {
  id: string;
  bookId: string;
  slug: string;
  title: string;
  orderIndex: number;
  status: ContentStatus;
  isFreePreview: boolean;
  wordCount: number;
  publishedAt: string | null;
}

export interface AuthorSummary {
  id: string;
  username: string;
  name: string | null;
  avatarUrl: string | null;
}

export interface CategorySummary {
  id: string;
  slug: string;
  name: string;
}

export interface TagSummary {
  id: string;
  slug: string;
  name: string;
}

export interface ContentAccessDecision {
  allowed: boolean;
  reason:
    | "public"
    | "owner"
    | "admin"
    | "entitlement"
    | "subscription"
    | "free_preview"
    | "purchase_required"
    | "subscription_required"
    | "not_published";
}
