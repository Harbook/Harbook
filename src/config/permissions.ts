/**
 * Permission & role catalog (client-safe).
 * Seeds copy ROLE_PERMISSIONS into the DB; runtime checks read the DB
 * (admins may customize roles later). "*" grants everything.
 */

export const PERMISSIONS = [
  { key: "content:create", group: "content", description: "Create drafts and content" },
  { key: "content:edit", group: "content", description: "Edit own content" },
  { key: "content:publish", group: "content", description: "Publish and unpublish content" },
  { key: "content:delete", group: "content", description: "Delete own content" },
  { key: "export:use", group: "export", description: "Export PDF/EPUB/DOCX" },
  { key: "ai:use", group: "ai", description: "Use AI assistance" },
  { key: "marketplace:sell", group: "marketplace", description: "List products for sale" },
  { key: "wallet:view", group: "wallet", description: "View wallet and ledger" },
  { key: "wallet:payout", group: "wallet", description: "Request payouts" },
  { key: "social:interact", group: "social", description: "Like, comment, follow, bookmark" },
  { key: "social:post", group: "social", description: "Create feed posts" },
  { key: "messaging:use", group: "messaging", description: "Send direct messages" },
  { key: "admin:access", group: "admin", description: "Access the admin panel" },
  { key: "admin:users", group: "admin", description: "Manage users and roles" },
  { key: "admin:content", group: "admin", description: "Manage all content" },
  { key: "admin:marketplace", group: "admin", description: "Manage products and orders" },
  {
    key: "admin:finance",
    group: "admin",
    description: "Manage transactions, payouts, plans, currencies, gateways",
  },
  { key: "admin:moderation", group: "admin", description: "Moderate content and users" },
  { key: "admin:reports", group: "admin", description: "Handle abuse reports" },
  { key: "admin:dmca", group: "admin", description: "Handle DMCA cases" },
  { key: "admin:settings", group: "admin", description: "Manage platform settings" },
] as const;

export type PermissionKey = (typeof PERMISSIONS)[number]["key"];
export type PermissionGroup = (typeof PERMISSIONS)[number]["group"];

export const ROLE_KEYS = ["ADMIN", "MODERATOR", "AUTHOR", "READER"] as const;
export type RoleKey = (typeof ROLE_KEYS)[number];

export const ROLE_PERMISSIONS: Record<RoleKey, readonly string[]> = {
  ADMIN: ["*"],
  MODERATOR: [
    "admin:access",
    "admin:moderation",
    "admin:reports",
    "admin:dmca",
    "admin:content",
    "social:interact",
    "social:post",
    "messaging:use",
  ],
  AUTHOR: [
    "content:create",
    "content:edit",
    "content:publish",
    "content:delete",
    "export:use",
    "ai:use",
    "marketplace:sell",
    "wallet:view",
    "wallet:payout",
    "social:interact",
    "social:post",
    "messaging:use",
  ],
  READER: ["social:interact", "messaging:use"],
};

export function hasPermission(permissions: readonly string[], key: string): boolean {
  return permissions.includes("*") || permissions.includes(key);
}
