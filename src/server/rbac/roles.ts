import { ROLE_KEYS, ROLE_PERMISSIONS, type RoleKey } from "@/config/permissions";

/**
 * Role metadata for admin UIs and documentation.
 * The source of truth for which permissions each role has lives in
 * config/permissions.ts — this module adds human-readable descriptions.
 */

export interface RoleInfo {
  key: RoleKey;
  name: string;
  description: string;
  permissionCount: number;
  isSystem: boolean;
}

const ROLE_META: Record<RoleKey, { name: string; description: string }> = {
  ADMIN: {
    name: "Administrator",
    description:
      "Full platform control including user management, finance, moderation and settings.",
  },
  MODERATOR: {
    name: "Moderator",
    description: "Content moderation, report resolution and DMCA case handling.",
  },
  AUTHOR: {
    name: "Author",
    description: "Write, publish and sell content. Access to analytics, wallet and AI tools.",
  },
  READER: {
    name: "Reader",
    description: "Read, follow, comment, like and purchase content.",
  },
};

export function getRoleInfo(key: RoleKey): RoleInfo {
  const meta = ROLE_META[key];
  const permissions = ROLE_PERMISSIONS[key] ?? [];
  return {
    key,
    name: meta.name,
    description: meta.description,
    permissionCount: permissions.includes("*") ? 999 : permissions.length,
    isSystem: true,
  };
}

export function listRoles(): RoleInfo[] {
  return ROLE_KEYS.map(getRoleInfo);
}

export function isValidRoleKey(value: string): value is RoleKey {
  return ROLE_KEYS.includes(value as RoleKey);
}
