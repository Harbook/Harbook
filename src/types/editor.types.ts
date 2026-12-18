export type DraftType = "ARTICLE" | "BOOK" | "POST";

export interface DraftSummary {
  id: string;
  type: DraftType;
  title: string;
  excerpt: string | null;
  coverImageUrl: string | null;
  categoryId: string | null;
  category: { id: string; slug: string; name: string } | null;
  wordCount: number;
  settings: Record<string, unknown>;
  lastSavedAt: string;
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
  tags: Array<{ id: string; slug: string; name: string }>;
  article: { id: string; slug: string; status: string } | null;
  book: { id: string; slug: string; status: string } | null;
}

export interface DraftDetail extends DraftSummary {
  content: unknown;
  contentText: string;
}

export interface DraftVersion {
  id: string;
  version: number;
  wordCount: number;
  note: string | null;
  createdAt: string;
  createdBy: {
    id: string;
    username: string;
    name: string | null;
    avatarUrl: string | null;
  } | null;
}

export interface AutosaveResult {
  draftId: string;
  wordCount: number;
  savedAt: string;
  updatedAt: string;
  snapshotVersion: number | null;
}

export interface PublishOptions {
  access: "FREE" | "PAID" | "SUBSCRIBERS";
  priceCents: number;
  currencyCode: string;
  categoryId?: string | null;
  excerpt?: string | null;
  coverImageUrl?: string | null;
  tags?: string[];
}

export interface PublishResult {
  targetType: "ARTICLE" | "BOOK";
  content: { id: string; slug: string };
}

export type AutosaveStatus = "idle" | "pending" | "saving" | "saved" | "error" | "conflict";
