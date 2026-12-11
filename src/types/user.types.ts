export type UserStatus = "ACTIVE" | "PENDING" | "SUSPENDED" | "BANNED" | "DELETED";

export interface UserProfile {
  id: string;
  email: string;
  username: string;
  name: string | null;
  avatarUrl: string | null;
  coverUrl: string | null;
  bio: string | null;
  locale: string;
  timezone: string;
  roleKey: string;
  emailVerified: boolean;
  twoFactorEnabled: boolean;
  createdAt: string;
  preferences: Record<string, unknown>;
}

/** Aggregate counters shown on a public author profile. */
export interface AuthorStats {
  articles: number;
  books: number;
  posts: number;
  followers: number;
  following: number;
  likes: number;
  views: number;
  comments: number;
}

export interface PublicProfile {
  id: string;
  username: string;
  name: string | null;
  bio: string | null;
  avatarUrl: string | null;
  coverUrl: string | null;
  memberSince: string;
  stats: AuthorStats;
  isFollowing: boolean;
}

export interface AdminUserSummary {
  id: string;
  email: string;
  username: string;
  name: string | null;
  avatarUrl: string | null;
  status: UserStatus;
  roleKey: string;
  roleName: string;
  emailVerified: boolean;
  twoFactorEnabled: boolean;
  createdAt: string;
  lastLoginAt: string | null;
  stats: {
    articles: number;
    books: number;
    followers: number;
    orders: number;
  };
}
