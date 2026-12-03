/**
 * Client-side constants.
 * For server-side env vars, use `@/config/env` instead.
 */

export const APP_NAME = "Harbook";
export const APP_TAGLINE = "Publish anything. Reach everyone.";

export const ROUTES = {
  HOME: "/",
  LOGIN: "/login",
  REGISTER: "/register",
  DASHBOARD: "/dashboard",
  EDITOR: "/editor",
  LIBRARY: "/library",
  WALLET: "/wallet",
  SETTINGS: "/settings",
  ADMIN: "/admin",
  EXPLORE: "/explore",
  PRICING: "/pricing",
  ARTICLES: "/articles",
  BOOKS: "/books",
  AUTHORS: "/authors",
  CATEGORIES: "/categories",
  SEARCH: "/search",
  FEED: "/feed",
  MESSAGES: "/messages",
  NOTIFICATIONS: "/notifications",
} as const;

export const PAGINATION = {
  DEFAULT_PAGE_SIZE: 20,
  MAX_PAGE_SIZE: 100,
} as const;

export const VALIDATION = {
  USERNAME_MIN: 3,
  USERNAME_MAX: 30,
  PASSWORD_MIN: 8,
  PASSWORD_MAX: 128,
  EMAIL_MAX: 254,
  BIO_MAX: 500,
  TITLE_MAX: 200,
  EXCERPT_MAX: 500,
  POST_MAX: 2000,
  COMMENT_MAX: 2000,
} as const;

export const STORAGE = {
  MAX_IMAGE_MB: 5,
  MAX_FILE_MB: 50,
  ALLOWED_IMAGE_TYPES: ["image/jpeg", "image/png", "image/webp", "image/gif", "image/avif"],
  ALLOWED_DOCUMENT_TYPES: [
    "application/pdf",
    "application/epub+zip",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ],
} as const;
