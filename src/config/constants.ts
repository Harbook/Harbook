/** App-wide constants. Client-safe (no server env imports). */

// Cookies
export const ACCESS_TOKEN_COOKIE = "up_access";
export const REFRESH_TOKEN_COOKIE = "up_refresh";
export const LOCALE_COOKIE = "NEXT_LOCALE"; // next-intl default
// Short-lived cookie carrying the 2FA challenge for OAuth-initiated logins.
export const TWO_FACTOR_CHALLENGE_COOKIE = "up_2fa_challenge";

// Pagination
export const DEFAULT_PAGE_SIZE = 20;
export const MAX_PAGE_SIZE = 100;

// Auth & users
export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 128;
export const USERNAME_MIN_LENGTH = 3;
export const USERNAME_MAX_LENGTH = 30;
export const USERNAME_REGEX = /^[a-z0-9_]+$/;
export const BIO_MAX_LENGTH = 500;
export const EMAIL_TOKEN_TTL_MINUTES = 60;
export const RESET_TOKEN_TTL_MINUTES = 30;

// Two-factor authentication
export const TWO_FACTOR_CHALLENGE_TTL_SECONDS = 300; // 5 minutes
export const BACKUP_CODES_COUNT = 10;
export const EMAIL_CODE_TTL_MINUTES = 10;
export const EMAIL_CODE_RESEND_COOLDOWN_SECONDS = 60;

// Content
export const SLUG_MAX_LENGTH = 80;
export const TITLE_MAX_LENGTH = 200;
export const EXCERPT_MAX_LENGTH = 300;
export const READING_WORDS_PER_MINUTE = 200;

// Editor
export const AUTOSAVE_DEBOUNCE_MS = 2000;
export const SNAPSHOT_EVERY_N_SAVES = 25;
export const MAX_DRAFT_VERSIONS = 50;

// Commerce
export const REFUND_WINDOW_DAYS = 7; // pending → available after this window
export const ORDER_NUMBER_PREFIX = "ORD";
export const MAX_BPS = 10_000; // 100%

// Feed
export const FEED_PAGE_SIZE = 20;
export const FANOUT_FOLLOWER_LIMIT = 10_000; // celebrities use pull-based feed

// Uploads
export const IMAGE_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "image/avif",
] as const;
export const DOCUMENT_MIME_TYPES = [
  "application/pdf",
  "application/epub+zip",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
] as const;

// AI
export const AI_SUGGEST_MAX_INPUT_CHARS = 8000;
