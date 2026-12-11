import { PERMISSIONS, type PermissionKey, type PermissionGroup } from "@/config/permissions";

/**
 * Permission catalog helpers.
 * Used by the admin UI to render permission toggles grouped by category,
 * and by tests to validate that every referenced permission actually exists.
 */

export interface PermissionInfo {
  key: PermissionKey;
  group: PermissionGroup;
  description: string;
}

export function getPermissionInfo(key: PermissionKey): PermissionInfo | null {
  const perm = PERMISSIONS.find((p) => p.key === key);
  if (!perm) return null;
  return perm;
}

export function listPermissions(): readonly PermissionInfo[] {
  return PERMISSIONS;
}

export function listPermissionGroups(): PermissionGroup[] {
  const groups = new Set<PermissionGroup>();
  for (const perm of PERMISSIONS) groups.add(perm.group);
  return Array.from(groups).sort();
}

export function getPermissionsByGroup(group: PermissionGroup): readonly PermissionInfo[] {
  return PERMISSIONS.filter((p) => p.group === group);
}

export function isValidPermissionKey(value: string): value is PermissionKey {
  return PERMISSIONS.some((p) => p.key === value);
}

/** Validate that a list of permission keys are all legitimate. */
export function validatePermissionKeys(keys: string[]): {
  valid: PermissionKey[];
  invalid: string[];
} {
  const valid: PermissionKey[] = [];
  const invalid: string[] = [];
  for (const key of keys) {
    if (isValidPermissionKey(key)) valid.push(key);
    else invalid.push(key);
  }
  return { valid, invalid };
}
