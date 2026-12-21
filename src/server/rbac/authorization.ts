import { hasPermission, type PermissionKey } from "@/config/permissions";

/**
 * Runtime authorization helper.
 * Wraps permission checks in a consistent API so services never import
 * config/permissions directly and can be tested with mock permission sets.
 */

export interface AuthContext {
  userId: string;
  permissions: PermissionKey[];
  roleKey: string;
}

export function authorize(ctx: AuthContext, required: PermissionKey | PermissionKey[]): boolean {
  const perms = Array.isArray(required) ? required : [required];
  return perms.every((permission) => hasPermission(ctx.permissions, permission));
}

export function assertAuthorized(
  ctx: AuthContext,
  required: PermissionKey | PermissionKey[],
  message?: string,
): void {
  if (!authorize(ctx, required)) {
    throw new Error(
      message ??
        `Missing required permission: ${Array.isArray(required) ? required.join(", ") : required}`,
    );
  }
}

/** Check ownership OR admin override. */
export function isOwnerOrAdmin(
  ctx: AuthContext,
  ownerId: string,
  adminPermission: PermissionKey = "admin:content",
): boolean {
  return ctx.userId === ownerId || hasPermission(ctx.permissions, adminPermission);
}
