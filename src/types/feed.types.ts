export type PostVisibility = "PUBLIC" | "FOLLOWERS" | "PRIVATE";

export interface PostView {
  id: string;
  body: string;
  media: unknown[];
  visibility: PostVisibility;
  likeCount: number;
  commentCount: number;
  shareCount: number;
  publishedAt: string;
  createdAt: string;
  author: {
    id: string;
    username: string;
    name: string | null;
    avatarUrl: string | null;
  };
  article: { id: string; slug: string; title: string } | null;
  book: { id: string; slug: string; title: string } | null;
  viewerLiked: boolean;
}

export interface FollowCard {
  id: string;
  userId: string;
  username: string;
  name: string | null;
  avatarUrl: string | null;
  bio: string | null;
  createdAt: string;
}

export interface FeedItem extends PostView {
  score?: number;
  rankedAt?: string;
}
