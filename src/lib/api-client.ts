import { MAX_PAGE_SIZE } from "@/config/constants";
import type { ApiResponse, PaginatedMeta, Paginated } from "@/types/api.types";

/**
 * Browser API client for /api/v1.
 * - Unwraps the standard { success, data, meta } envelope.
 * - On 401: single-flight refresh via /auth/refresh, then retries once.
 * - Always sends JSON (CSRF guard requires it); FormData for uploads.
 * - Clamps pagination params to the server contract.
 * - Notifies listeners when the session is definitively unauthenticated.
 */

const BASE = "/api/v1";

export type QueryParams = Record<
  string,
  string | number | boolean | undefined | null | Array<string | number>
>;

type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

export interface RequestOptions {
  method?: HttpMethod;
  body?: unknown;
  query?: QueryParams;
  signal?: AbortSignal;
  timeoutMs?: number;
  headers?: Record<string, string>;
  /** internal: marks a post-refresh retry */
  _retried?: boolean;
}

export class ApiClientError extends Error {
  readonly code: string;
  readonly status: number;
  readonly details?: unknown;
  readonly requestId?: string;

  constructor(
    code: string,
    message: string,
    status: number,
    details?: unknown,
    requestId?: string,
  ) {
    super(message);
    this.name = "ApiClientError";
    this.code = code;
    this.status = status;
    this.details = details;
    this.requestId = requestId;
  }
}

// Paths that must never trigger the auto-refresh loop.
const REFRESH_EXCLUDED = [
  "/auth/login",
  "/auth/register",
  "/auth/refresh",
  "/auth/two-factor",
  "/auth/forgot-password",
  "/auth/reset-password",
  "/auth/verify-email",
  "/auth/logout",
  "/auth/logout-all",
];

const unauthorizedListeners = new Set<() => void>();

export function onUnauthorized(listener: () => void): () => void {
  unauthorizedListeners.add(listener);
  return () => unauthorizedListeners.delete(listener);
}

function notifyUnauthorized(): void {
  for (const listener of unauthorizedListeners) {
    try {
      listener();
    } catch {
      // listener errors must not break the client
    }
  }
}

let refreshPromise: Promise<boolean> | null = null;

async function refreshSession(): Promise<boolean> {
  if (!refreshPromise) {
    refreshPromise = (async () => {
      try {
        const res = await fetch(`${BASE}/auth/refresh`, {
          method: "POST",
          credentials: "include",
          cache: "no-store",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({}),
        });
        const json = (await res.json().catch(() => null)) as ApiResponse<unknown> | null;
        return res.ok && json?.success === true;
      } catch {
        return false;
      } finally {
        refreshPromise = null;
      }
    })();
  }
  return refreshPromise;
}

/**
 * The API validates pagination with `1 <= pageSize <= MAX_PAGE_SIZE` and rejects
 * anything else with a 422 for the whole request. Clamp here so one oversized
 * caller cannot blank an entire screen, and surface the mistake in development
 * instead of hiding it.
 */
function clampPagination(query: QueryParams): QueryParams {
  const next: QueryParams = { ...query };

  const clamp = (key: "page" | "pageSize", min: number, max: number) => {
    const raw = next[key];
    if (raw === undefined || raw === null || raw === "" || Array.isArray(raw)) return;
    const value = Number(raw);
    if (!Number.isFinite(value)) return;

    const clamped = Math.min(Math.max(min, Math.trunc(value)), max);
    if (clamped !== value && process.env.NODE_ENV !== "production") {
      console.warn(`[api] ${key}=${value} is outside the API contract; using ${clamped}.`);
    }
    next[key] = clamped;
  };

  clamp("page", 1, Number.MAX_SAFE_INTEGER);
  clamp("pageSize", 1, MAX_PAGE_SIZE);

  return next;
}

function buildUrl(path: string, query?: QueryParams): string {
  const url = `${BASE}${path.startsWith("/") ? path : `/${path}`}`;
  if (!query) return url;
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(clampPagination(query))) {
    if (value === undefined || value === null || value === "") continue;
    if (Array.isArray(value)) {
      for (const item of value) params.append(key, String(item));
    } else {
      params.set(key, String(value));
    }
  }
  const qs = params.toString();
  return qs ? `${url}?${qs}` : url;
}

/**
 * Successful envelope shape. `requestFull` only ever returns this branch —
 * failures throw `ApiClientError`.
 */
interface SuccessEnvelope<T> {
  success: true;
  data: T;
  meta?: PaginatedMeta;
  requestId?: string;
}

async function requestFull<T>(
  path: string,
  options: RequestOptions = {},
): Promise<SuccessEnvelope<T>> {
  const method = options.method ?? "GET";
  const isForm = typeof FormData !== "undefined" && options.body instanceof FormData;
  const carriesBody = method === "POST" || method === "PUT" || method === "PATCH";
  const body = isForm
    ? (options.body as FormData)
    : carriesBody || options.body !== undefined
      ? JSON.stringify(options.body ?? {})
      : undefined;

  const headers: Record<string, string> = { ...options.headers };
  if (body !== undefined && !isForm) headers["content-type"] = "application/json";

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), options.timeoutMs ?? 30_000);
  if (options.signal) {
    if (options.signal.aborted) controller.abort();
    else options.signal.addEventListener("abort", () => controller.abort(), { once: true });
  }

  let res: Response;
  try {
    res = await fetch(buildUrl(path, options.query), {
      method,
      credentials: "include",
      cache: "no-store",
      headers,
      body,
      signal: controller.signal,
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") {
      throw new ApiClientError("ABORTED", "Request aborted", 0);
    }
    throw new ApiClientError("NETWORK_ERROR", "Network error", 0);
  } finally {
    clearTimeout(timeout);
  }

  // Auto-refresh on 401 (except auth endpoints), then retry once.
  if (res.status === 401 && !REFRESH_EXCLUDED.includes(path) && !options._retried) {
    const refreshed = await refreshSession();
    if (refreshed) return requestFull<T>(path, { ...options, _retried: true });
    notifyUnauthorized();
  }

  if (res.status === 204) return { success: true, data: undefined as T };

  const json = (await res.json().catch(() => null)) as ApiResponse<T> | null;

  if (json && json.success === true) return json;

  if (json && json.success === false) {
    if (res.status === 401 && !REFRESH_EXCLUDED.includes(path)) notifyUnauthorized();
    throw new ApiClientError(
      json.error.code,
      json.error.message,
      res.status,
      json.error.details,
      json.requestId,
    );
  }

  if (res.ok) return { success: true, data: json as T };
  throw new ApiClientError("HTTP_ERROR", `Request failed (${res.status})`, res.status);
}

export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const envelope = await requestFull<T>(path, options);
  return envelope.data;
}

export const api = {
  get<T>(path: string, options?: Omit<RequestOptions, "method" | "body">): Promise<T> {
    return apiRequest<T>(path, { ...options, method: "GET" });
  },
  post<T>(
    path: string,
    body?: unknown,
    options?: Omit<RequestOptions, "method" | "body">,
  ): Promise<T> {
    return apiRequest<T>(path, { ...options, method: "POST", body });
  },
  put<T>(
    path: string,
    body?: unknown,
    options?: Omit<RequestOptions, "method" | "body">,
  ): Promise<T> {
    return apiRequest<T>(path, { ...options, method: "PUT", body });
  },
  patch<T>(
    path: string,
    body?: unknown,
    options?: Omit<RequestOptions, "method" | "body">,
  ): Promise<T> {
    return apiRequest<T>(path, { ...options, method: "PATCH", body });
  },
  del<T>(path: string, options?: Omit<RequestOptions, "method">): Promise<T> {
    return apiRequest<T>(path, { ...options, method: "DELETE" });
  },
  upload<T>(
    path: string,
    form: FormData,
    options?: Omit<RequestOptions, "method" | "body">,
  ): Promise<T> {
    return apiRequest<T>(path, { ...options, method: "POST", body: form, timeoutMs: 120_000 });
  },

  /**
   * Paginated GET.
   *
   * Tolerates both server layouts:
   *   1. { success, data: T[], meta }
   *   2. { success, data: { items: T[], meta } }
   *
   * Always returns an iterable `items` array and a usable `meta` object, so list
   * screens can neither crash on `.map` nor render an empty list because of an
   * envelope mismatch.
   */
  async getPage<T>(
    path: string,
    options?: Omit<RequestOptions, "method" | "body">,
  ): Promise<Paginated<T>> {
    const envelope = await requestFull<T[] | { items?: T[]; meta?: PaginatedMeta }>(path, {
      ...options,
      method: "GET",
    });

    const data = envelope.data;
    let items: T[] = [];
    let meta: PaginatedMeta | undefined;

    if (Array.isArray(data)) {
      items = data;
      meta = envelope.meta;
    } else if (data && Array.isArray(data.items)) {
      items = data.items;
      meta = data.meta ?? envelope.meta;
    }

    return {
      items,
      meta: (meta ?? {
        page: 1,
        pageSize: items.length || 10,
        total: items.length,
        totalPages: 1,
      }) as PaginatedMeta,
    };
  },

  /**
   * Fetch every page of a paginated endpoint.
   *
   * Only for bounded, owner-scoped collections where the UI needs the complete
   * set to operate safely — for example the chapters of one book, which must all
   * be present before sending a reorder payload. `maxItems` is a hard stop so a
   * misbehaving endpoint can never spin forever.
   */
  async getAll<T>(
    path: string,
    options: Omit<RequestOptions, "method" | "body"> & { maxItems?: number } = {},
  ): Promise<T[]> {
    const { maxItems = 1000, query, ...rest } = options;
    const collected: T[] = [];
    let page = 1;

    while (collected.length < maxItems) {
      const result = await api.getPage<T>(path, {
        ...rest,
        query: { ...query, page, pageSize: MAX_PAGE_SIZE },
      });

      collected.push(...result.items);
      if (result.items.length === 0) break;
      if (page >= (result.meta.totalPages || 1)) break;
      page += 1;
    }

    return collected.slice(0, maxItems);
  },
};
