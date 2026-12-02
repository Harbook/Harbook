import { NextResponse } from "next/server";
import type { ApiSuccess, PaginatedMeta } from "@/types/api.types";
import { normalizeError } from "@/server/core/errors";
import { createLogger } from "@/server/core/logger";

const logger = createLogger("api-response");

export const REQUEST_ID_HEADER = "x-request-id";

/** 200 OK with the standard envelope. */
export function ok<T>(data: T, init?: ResponseInit): NextResponse<ApiSuccess<T>> {
  return NextResponse.json({ success: true, data }, { status: 200, ...init });
}

/** 201 Created. */
export function created<T>(data: T): NextResponse<ApiSuccess<T>> {
  return NextResponse.json({ success: true, data }, { status: 201 });
}

/** 204 No Content. */
export function noContent(): NextResponse {
  return new NextResponse(null, { status: 204 });
}

/** 200 OK with pagination meta. */
export function paginated<T>(
  items: T[],
  meta: PaginatedMeta,
): NextResponse<ApiSuccess<T[]>> {
  return NextResponse.json({ success: true, data: items, meta });
}

/**
 * Convert any thrown error into the standard error response.
 * 5xx → logged as errors with stack; 4xx → debug (expected client errors).
 */
export function handleApiError(error: unknown, requestId?: string): NextResponse {
  const appError = normalizeError(error);

  if (appError.status >= 500) {
    logger.error(
      { err: error, code: appError.code, requestId },
      appError.message,
    );
  } else {
    logger.debug({ code: appError.code, requestId }, appError.message);
  }

  return NextResponse.json(
    {
      success: false as const,
      error: appError.toBody(),
      ...(requestId ? { requestId } : {}),
    },
    {
      status: appError.status,
      headers: requestId ? { [REQUEST_ID_HEADER]: requestId } : undefined,
    },
  );
}