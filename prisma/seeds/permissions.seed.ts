import type { PrismaClient } from "@prisma/client";
import { PERMISSIONS } from "../../src/config/permissions";

/**
 * Code-driven: permissions are upserted from the catalog on every seed run.
 * Removing a key from the catalog does NOT delete it here (avoids breaking
 * custom roles) — clean up unused permissions manually if needed.
 */
export async function seedPermissions(prisma: PrismaClient): Promise<number> {
  for (const permission of PERMISSIONS) {
    await prisma.permission.upsert({
      where: { key: permission.key },
      update: { group: permission.group, description: permission.description },
      create: {
        key: permission.key,
        group: permission.group,
        description: permission.description,
      },
    });
  }
  return PERMISSIONS.length;
}
