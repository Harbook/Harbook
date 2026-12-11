/**
 * Standard API envelope shared by server responses and the client SDK.
 *
 * Every API route returns one of two shapes:
 *   { success: true,  data: T, meta?: PaginatedMeta }
 *   { success: false, error: { code, message, details? }, requestId? }
 */

// ----------------------------- Pagination -----------------------------

export interface PaginatedMeta {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
  hasNext: boolean;
  hasPrev: boolean;
}

/**
 * Incoming pagination from the client.
 * All fields optional — server-side zod schemas apply defaults before use.
 */
export interface PaginationQuery {
  page?: number;
  pageSize?: number;
  sort?: string;
  order?: "asc" | "desc";
  cursor?: string;
}

/**
 * Validated pagination after zod parsing.
 * `page` and `pageSize` are guaranteed to be numbers (defaults applied).
 */
export interface ValidatedPagination {
  page: number;
  pageSize: number;
  sort?: string;
  order: "asc" | "desc";
  cursor?: string;
}

export interface CursorPage<T> {
  items: T[];
  nextCursor: string | null;
  hasMore: boolean;
}

export interface Paginated<T> {
  items: T[];
  meta: PaginatedMeta;
}

// ----------------------------- API Envelope -----------------------------

export interface ApiSuccess<T> {
  success: true;
  data: T;
  meta?: PaginatedMeta;
  requestId?: string;
}

export interface ApiErrorBody {
  code: string;
  message: string;
  details?: Record<string, unknown>;
  /** Optional HTTP status for richer client error handling. */
  status?: number;
}

export interface ApiErrorResponse {
  success: false;
  error: ApiErrorBody;
  requestId?: string;
}

export type ApiResponse<T> = ApiSuccess<T> | ApiErrorResponse;

// ----------------------------- Common Field Types -----------------------------

/** Reusable type for "who owns this" references across the app. */
export interface UserReference {
  id: string;
  username: string;
  name: string | null;
  avatarUrl: string | null;
}

export interface UserReferenceWithEmail extends UserReference {
  email: string;
}

/** Common shape for anything that can be viewed by the public. */
export interface PublicContentView {
  id: string;
  slug: string;
  title: string;
  coverImageUrl: string | null;
  status: string;
  access: "FREE" | "PAID" | "SUBSCRIBERS";
}

// ----------------------------- Query helpers -----------------------------

/**
 * Generic list query type — combines pagination with arbitrary filters.
 *
 * @example
 * ```ts
 * interface ListUsersQuery extends ListQuery {
 *   status?: UserStatus;
 *   role?: RoleKey;
 * }
 * ```
 */
export interface ListQuery extends PaginationQuery {
  q?: string;
}

// ----------------------------- Viewer context -----------------------------

/**
 * Resolved identity of the caller. Used by every service that needs to
 * enforce ownership or admin overrides without reaching for `auth` directly.
 */
export interface ViewerContext {
  userId: string | null;
  permissions: string[];
}
