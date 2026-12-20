import type { PermissionKey } from "@/config/permissions";

/**
 * Policy definitions map high-level actions to the specific permissions
 * required. Keeps route handlers readable and makes it trivial to audit
 * what each action demands.
 */

export const POLICIES: Record<string, PermissionKey[]> = {
  // Content
  "content:create": ["content:create"],
  "content:edit": ["content:edit"],
  "content:publish": ["content:publish"],
  "content:delete": ["content:delete"],
  "content:view-draft": ["content:create"],

  // Marketplace
  "marketplace:sell": ["marketplace:sell"],
  "marketplace:buy": [], // any authenticated user
  "marketplace:refund": ["marketplace:sell"],

  // Wallet
  "wallet:view": ["wallet:view"],
  "wallet:payout": ["wallet:payout"],

  // Social
  "social:interact": ["social:interact"],
  "social:post": ["social:interact"],

  // AI
  "ai:use": ["ai:use"],

  // Export
  "export:use": ["export:use"],

  // Admin
  "admin:access": ["admin:access"],
  "admin:users": ["admin:users"],
  "admin:content": ["admin:content"],
  "admin:finance": ["admin:finance"],
  "admin:marketplace": ["admin:marketplace"],
  "admin:moderation": ["admin:moderation"],
  "admin:reports": ["admin:reports"],
  "admin:dmca": ["admin:dmca"],
  "admin:settings": ["admin:settings"],
};

export function getRequiredPermissions(action: string): PermissionKey[] {
  return POLICIES[action] ?? [];
}
