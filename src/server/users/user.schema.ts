import { z } from "zod";
import { emailSchema, passwordSchema, usernameSchema } from "@/server/core/validation";
import { BIO_MAX_LENGTH, PASSWORD_MAX_LENGTH } from "@/config/constants";
import { ROLE_KEYS } from "@/config/permissions";
import { routing } from "@/i18n/routing";

const localeSchema = z.enum(routing.locales as unknown as [string, ...string[]]);
const nullableText = (max: number) => z.string().trim().max(max).nullish();
const nullableUrl = z.string().url().nullish();

export const updateProfileSchema = z.object({
  name: nullableText(100),
  username: usernameSchema.optional(),
  bio: nullableText(BIO_MAX_LENGTH),
  avatarUrl: nullableUrl,
  coverUrl: nullableUrl,
  locale: localeSchema.optional(),
  timezone: z.string().trim().max(64).optional(),
});

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1).max(PASSWORD_MAX_LENGTH),
    newPassword: passwordSchema,
    revokeOtherSessions: z.boolean().optional().default(true),
  })
  .refine((data) => data.currentPassword !== data.newPassword, {
    path: ["newPassword"],
    message: "New password must differ from the current one",
  });

export const userPreferencesSchema = z.object({
  theme: z.enum(["light", "dark", "system"]).optional(),
  readingFontSize: z.enum(["sm", "md", "lg"]).optional(),
  emailDigest: z.enum(["off", "daily", "weekly"]).optional(),
  compactLists: z.boolean().optional(),
  autoplayMedia: z.boolean().optional(),
});

export const updatePreferencesSchema = z.object({
  locale: localeSchema.optional(),
  timezone: z.string().trim().max(64).optional(),
  preferences: userPreferencesSchema.optional(),
});

/** Used by admin endpoints later. */
export const adminUpdateUserSchema = z.object({
  roleKey: z.enum(ROLE_KEYS).optional(),
  status: z.enum(["ACTIVE", "PENDING", "SUSPENDED", "BANNED", "DELETED"]).optional(),
  email: emailSchema.optional(),
  name: nullableText(100),
});

export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;
export type UpdatePreferencesInput = z.infer<typeof updatePreferencesSchema>;
export type UserPreferences = z.infer<typeof userPreferencesSchema>;
export type AdminUpdateUserInput = z.infer<typeof adminUpdateUserSchema>;
