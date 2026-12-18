import { Prisma } from "@prisma/client";
import { ZodError } from "zod";

/**
 * Unified application error system.
 * Every API error flows through AppError → handleApiError (core/response).
 */

export const ERROR_CATALOG = {
  BAD_REQUEST: { status: 400, message: "Bad request" },
  VALIDATION_ERROR: { status: 422, message: "Validation failed" },
  UNAUTHORIZED: { status: 401, message: "Authentication required" },
  FORBIDDEN: { status: 403, message: "You do not have permission to perform this action" },
  EMAIL_NOT_VERIFIED: { status: 403, message: "Verify your email to perform this action" },
  NOT_FOUND: { status: 404, message: "Resource not found" },
  CONFLICT: { status: 409, message: "Resource already exists" },
  PAYLOAD_TOO_LARGE: { status: 413, message: "Payload too large" },
  UNSUPPORTED_MEDIA_TYPE: { status: 415, message: "Unsupported media type" },
  RATE_LIMITED: { status: 429, message: "Too many requests" },
  QUOTA_EXCEEDED: { status: 429, message: "Quota exceeded" },
  PAYMENT_REQUIRED: { status: 402, message: "Payment required" },
  SERVICE_UNAVAILABLE: { status: 503, message: "Service temporarily unavailable" },
  INTERNAL: { status: 500, message: "Internal server error" },
} as const;

export type ErrorCode = keyof typeof ERROR_CATALOG;

export class AppError extends Error {
  readonly code: ErrorCode;
  readonly status: number;
  readonly details?: unknown;
  /** Whether the message is safe to expose to clients (5xx messages are hidden). */
  readonly expose: boolean;

  constructor(code: ErrorCode, message?: string, details?: unknown, cause?: unknown) {
    const entry = ERROR_CATALOG[code];
    super(message ?? entry.message, cause !== undefined ? { cause } : undefined);
    this.name = "AppError";
    this.code = code;
    this.status = entry.status;
    this.details = details;
    this.expose = entry.status < 500;
  }

  toBody() {
    return {
      code: this.code,
      message: this.expose ? this.message : ERROR_CATALOG.INTERNAL.message,
      ...(this.details !== undefined && this.expose ? { details: this.details } : {}),
    };
  }
}

// ----------------------------- Factories -----------------------------

export const badRequest = (m?: string, d?: unknown) => new AppError("BAD_REQUEST", m, d);
export const validationError = (d?: unknown, m?: string) => new AppError("VALIDATION_ERROR", m, d);
export const unauthorized = (m?: string) => new AppError("UNAUTHORIZED", m);
export const forbidden = (m?: string) => new AppError("FORBIDDEN", m);
export const emailNotVerified = () => new AppError("EMAIL_NOT_VERIFIED");
export const notFound = (m?: string) => new AppError("NOT_FOUND", m);
export const conflict = (m?: string, d?: unknown) => new AppError("CONFLICT", m, d);
export const payloadTooLarge = (m?: string) => new AppError("PAYLOAD_TOO_LARGE", m);
export const unsupportedMediaType = (m?: string) => new AppError("UNSUPPORTED_MEDIA_TYPE", m);
export const rateLimited = (retryAfterSeconds?: number) =>
  new AppError("RATE_LIMITED", undefined, retryAfterSeconds ? { retryAfterSeconds } : undefined);
export const quotaExceeded = (m?: string, d?: unknown) => new AppError("QUOTA_EXCEEDED", m, d);
export const paymentRequired = (m?: string) => new AppError("PAYMENT_REQUIRED", m);
export const serviceUnavailable = (m?: string, cause?: unknown) =>
  new AppError("SERVICE_UNAVAILABLE", m, undefined, cause);
export const internal = (m?: string, cause?: unknown) =>
  new AppError("INTERNAL", m, undefined, cause);

export function isAppError(error: unknown): error is AppError {
  return error instanceof AppError;
}

/** Convert any thrown value into a well-formed AppError. */
export function normalizeError(error: unknown): AppError {
  if (isAppError(error)) return error;

  if (error instanceof ZodError) {
    return validationError(error.flatten().fieldErrors);
  }

  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    switch (error.code) {
      case "P2002":
        return conflict("A record with these unique fields already exists", {
          fields: error.meta?.target,
        });
      case "P2025":
        return notFound();
      case "P2003":
        return badRequest("Related resource does not exist");
      default:
        return internal("Database error", error);
    }
  }

  if (error instanceof Prisma.PrismaClientValidationError) {
    return badRequest("Invalid database query");
  }

  if (error instanceof Error) {
    return internal(error.message, error);
  }

  return internal("Unknown error", error);
}
