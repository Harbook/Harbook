import { unauthorized } from "@/server/core/errors";
import { userRepository } from "@/server/users/user.repository";
import type { UpdatePreferencesInput, UserPreferences } from "@/server/users/user.schema";

export const DEFAULT_PREFERENCES: Required<UserPreferences> = {
  theme: "system",
  readingFontSize: "md",
  emailDigest: "off",
  compactLists: false,
  autoplayMedia: false,
};

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

export interface PreferencesResult {
  locale: string;
  timezone: string;
  preferences: Required<UserPreferences>;
}

export async function getMyPreferences(userId: string): Promise<PreferencesResult> {
  const user = await userRepository.findById(userId);
  if (!user) throw unauthorized();

  return {
    locale: user.locale,
    timezone: user.timezone,
    preferences: {
      ...DEFAULT_PREFERENCES,
      ...(asRecord(user.preferences) as Partial<UserPreferences>),
    },
  };
}

/** Shallow-merges only known preference keys (never blindly trusts the payload). */
export async function updateMyPreferences(
  userId: string,
  input: UpdatePreferencesInput,
): Promise<PreferencesResult> {
  const current = await getMyPreferences(userId);
  const merged = { ...current.preferences, ...(input.preferences ?? {}) };

  await userRepository.updatePreferences(userId, {
    locale: input.locale,
    timezone: input.timezone,
    preferences: merged,
  });

  return getMyPreferences(userId);
}
