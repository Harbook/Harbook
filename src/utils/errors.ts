/**
 * Client-side error helpers.
 * Mirrors the server-side `errors` module but runs in the browser and never
 * imports Node-only APIs.
 */

export class AppError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly status: number = 500,
    public readonly details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = "AppError";
  }
}

export function isAppError(value: unknown): value is AppError {
  return value instanceof AppError;
}

interface ErrorPayload {
  error?: {
    code?: string;
    message?: string;
    details?: Record<string, unknown>;
  };
}

/** Translate a fetch/Response error into an AppError with a friendly code. */
export async function toAppError(response: Response): Promise<AppError> {
  let payload: ErrorPayload | null = null;
  try {
    payload = (await response.json()) as ErrorPayload;
  } catch {
    payload = null;
  }

  const code = payload?.error?.code ?? `HTTP_${response.status}`;
  const rawMessage = payload?.error?.message ?? response.statusText;
  const message = rawMessage || "Request failed";
  return new AppError(code, message, response.status, payload?.error?.details);
}

/** Group validation errors by field so forms can display them inline. */
export function groupFieldErrors(
  details: Record<string, string[]> | undefined,
): Record<string, string> {
  if (!details) return {};
  const result: Record<string, string> = {};
  for (const [field, messages] of Object.entries(details)) {
    if (Array.isArray(messages) && messages.length > 0) {
      result[field] = messages[0]!;
    }
  }
  return result;
}

/** Safely extract the user-facing message from any caught value. */
export function extractErrorMessage(error: unknown, fallback = "Something went wrong."): string {
  if (error instanceof AppError) return error.message;
  if (error instanceof Error) return error.message;
  if (typeof error === "string") return error;
  return fallback;
}
