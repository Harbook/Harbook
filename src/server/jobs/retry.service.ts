import { createLogger } from "@/server/core/logger";

const logger = createLogger("jobs:retry");

export interface RetryOptions {
  /** Max attempts (including the first try). */
  attempts: number;
  /** Base delay in ms. Doubles each attempt. */
  baseDelayMs: number;
  /** Upper bound on the delay. */
  maxDelayMs: number;
  /** Optional predicate — return false to stop retrying immediately. */
  shouldRetry?: (error: unknown, attempt: number) => boolean;
  /** Optional abort signal. */
  signal?: AbortSignal;
}

const DEFAULTS: RetryOptions = {
  attempts: 4,
  baseDelayMs: 250,
  maxDelayMs: 10_000,
};

/**
 * Generic async retry with exponential backoff + full jitter.
 * Used anywhere a transient failure is expected (HTTP calls, provider APIs).
 */
export async function retry<T>(
  label: string,
  fn: (attempt: number) => Promise<T>,
  options: Partial<RetryOptions> = {},
): Promise<T> {
  const opts: RetryOptions = { ...DEFAULTS, ...options };
  let lastError: unknown;

  for (let attempt = 1; attempt <= opts.attempts; attempt++) {
    if (opts.signal?.aborted) throw lastError ?? new Error("aborted");
    try {
      return await fn(attempt);
    } catch (error) {
      lastError = error;
      if (attempt >= opts.attempts) break;
      if (opts.shouldRetry && !opts.shouldRetry(error, attempt)) break;

      const exponential = Math.min(opts.baseDelayMs * Math.pow(2, attempt - 1), opts.maxDelayMs);
      const jitter = Math.floor(Math.random() * exponential);
      logger.debug(
        { label, attempt, max: opts.attempts, delayMs: jitter },
        "Retry scheduled",
      );
      await sleep(jitter, opts.signal);
    }
  }

  throw lastError;
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal?.aborted) return resolve();
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener(
      "abort",
      () => {
        clearTimeout(timer);
        resolve();
      },
      { once: true },
    );
  });
}