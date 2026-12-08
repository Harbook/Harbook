import type { PrismaClient } from "@prisma/client";
import { PERMISSIONS, ROLE_KEYS, ROLE_PERMISSIONS } from "../../src/config/permissions";

const ROLE_META: Record<string, { name: string; description: string }> = {
  ADMIN: { name: "Administrator", description: "Full platform control" },
  MODERATOR: { name: "Moderator", description: "Content moderation, reports and DMCA" },
  AUTHOR: { name: "Author", description: "Write, publish and sell content" },
  READER: { name: "Reader", description: "Read, follow and interact" },
};

/**
 * System roles are synced from ROLE_PERMISSIONS. The "*" wildcard is expanded
 * into explicit permission rows so the database stays the source of truth.
 */
export async function seedRoles(prisma: PrismaClient): Promise<number> {
  const permissions = await prisma.permission.findMany({ select: { id: true, key: true } });
  const idByKey = new Map(permissions.map((p) => [p.key, p.id]));
  const allIds = permissions.map((p) => p.id);

  for (const roleKey of ROLE_KEYS) {
    const meta = ROLE_META[roleKey]!;
    const role = await prisma.role.upsert({
      where: { key: roleKey },
      update: { name: meta.name, description: meta.description, isSystem: true },
      create: { key: roleKey, name: meta.name, description: meta.description, isSystem: true },
    });

    const declared = ROLE_PERMISSIONS[roleKey];
    const permissionIds = declared.includes("*")
      ? allIds
      : declared.map((key) => idByKey.get(key)).filter((id): id is string => Boolean(id));

    await prisma.$transaction([
      prisma.rolePermission.deleteMany({
        where: { roleId: role.id, permissionId: { notIn: permissionIds } },
      }),
      prisma.rolePermission.createMany({
        data: permissionIds.map((permissionId) => ({ roleId: role.id, permissionId })),
        skipDuplicates: true,
      }),
    ]);
  }

  return ROLE_KEYS.length;
}

/** Exported for tooling/tests that need the full catalog size. */
export const PERMISSION_COUNT = PERMISSIONS.length;
