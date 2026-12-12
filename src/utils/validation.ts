/**
 * Client-side validation helpers.
 * Mirrors the zod schemas on the server but runs synchronously in the browser
 * for instant field-level feedback.
 */

export interface ValidationResult {
  valid: boolean;
  errors: Record<string, string>;
}

export type Validator<T> = (value: T) => string | null;

export const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const usernameRegex = /^[a-z0-9_]{3,30}$/;
export const slugRegex = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const urlRegex = /^https?:\/\/.+/i;

/** Run a set of validators against a single value and return the first error. */
export function runValidators<T>(value: T, validators: Validator<T>[]): string | null {
  for (const validator of validators) {
    const error = validator(value);
    if (error) return error;
  }
  return null;
}

/** Run validators against an object of fields. */
export function validateFields(
  values: Record<string, unknown>,
  validators: Record<string, Validator<unknown>[]>,
): ValidationResult {
  const errors: Record<string, string> = {};
  for (const [field, fieldValidators] of Object.entries(validators)) {
    const error = runValidators(values[field], fieldValidators as Validator<unknown>[]);
    if (error) errors[field] = error;
  }
  return { valid: Object.keys(errors).length === 0, errors };
}

// ─── Common validators ────────────────────────────────────────

export function required(message = "This field is required"): Validator<unknown> {
  return (value) => {
    if (value === null || value === undefined) return message;
    if (typeof value === "string" && value.trim() === "") return message;
    return null;
  };
}

export function minLength(min: number, message?: string): Validator<string> {
  return (value) => {
    if (typeof value !== "string") return null;
    if (value.length < min) return message ?? `Must be at least ${min} characters.`;
    return null;
  };
}

export function maxLength(max: number, message?: string): Validator<string> {
  return (value) => {
    if (typeof value !== "string") return null;
    if (value.length > max) return message ?? `Must be at most ${max} characters.`;
    return null;
  };
}

export function email(message = "Enter a valid email address."): Validator<string> {
  return (value) => {
    if (typeof value !== "string") return null;
    if (!emailRegex.test(value)) return message;
    return null;
  };
}

export function username(
  message = "Username must be 3–30 lowercase letters, numbers or underscores.",
): Validator<string> {
  return (value) => {
    if (typeof value !== "string") return null;
    if (!usernameRegex.test(value)) return message;
    return null;
  };
}

export function url(message = "Enter a full URL starting with http(s)://"): Validator<string> {
  return (value) => {
    if (typeof value !== "string") return null;
    if (!urlRegex.test(value)) return message;
    return null;
  };
}

export function password(
  message = "At least 8 characters, including a letter and a number.",
): Validator<string> {
  return (value) => {
    if (typeof value !== "string") return null;
    if (value.length < 8) return message;
    if (!/[a-zA-Z]/.test(value)) return message;
    if (!/\d/.test(value)) return message;
    return null;
  };
}

export function match(other: string, message = "Fields do not match."): Validator<string> {
  return (value) => {
    if (typeof value !== "string") return null;
    if (value !== other) return message;
    return null;
  };
}
