import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import { hashPassword } from "../src/server/auth/password.service";
import { seedPermissions } from "./seeds/permissions.seed";
import { seedRoles } from "./seeds/roles.seed";
import { seedCurrencies } from "./seeds/currencies.seed";
import { seedCategories } from "./seeds/categories.seed";
import { seedPlans } from "./seeds/plans.seed";
import { seedSettings } from "./seeds/settings.seed";
/**
 * Idempotent seed. Order matters: permissions → roles → currencies →
 * categories → plans (no-op) → admin user.
 *
 * Safety: an existing admin's password is NEVER reset unless
 * --reset-admin-password is passed explicitly.
 */

const prisma = new PrismaClient();

const out = (message: string) => process.stdout.write(`${message}\n`);

async function uniqueUsername(base: string): Promise<string> {
  for (let attempt = 0; attempt < 8; attempt++) {
    const candidate = attempt === 0 ? base : `${base}${attempt}`;
    const existing = await prisma.user.findUnique({ where: { username: candidate } });
    if (!existing) return candidate;
  }
  return `${base}${Date.now().toString().slice(-6)}`;
}

async function seedAdmin(): Promise<string> {
  const email = (process.env.SEED_ADMIN_EMAIL ?? "admin@example.com").trim().toLowerCase();
  const password = process.env.SEED_ADMIN_PASSWORD ?? "ChangeMe123!";
  const resetPassword = process.argv.includes("--reset-admin-password");

  if (process.env.NODE_ENV === "production" && password === "ChangeMe123!") {
    throw new Error(
      "Refusing to seed production admin with the default password. Set SEED_ADMIN_PASSWORD.",
    );
  }

  const adminRole = await prisma.role.findUnique({ where: { key: "ADMIN" } });
  if (!adminRole) throw new Error("ADMIN role missing — roles seed must run first");

  const existing = await prisma.user.findUnique({ where: { email } });

  if (existing) {
    await prisma.user.update({
      where: { id: existing.id },
      data: {
        roleId: adminRole.id,
        status: "ACTIVE",
        emailVerifiedAt: existing.emailVerifiedAt ?? new Date(),
        ...(resetPassword ? { passwordHash: await hashPassword(password) } : {}),
      },
    });
    await prisma.notificationPreference.upsert({
      where: { userId: existing.id },
      update: {},
      create: { userId: existing.id },
    });
    return resetPassword ? "updated (password reset)" : "updated (password preserved)";
  }

  const username = await uniqueUsername("admin");
  const user = await prisma.user.create({
    data: {
      email,
      username,
      name: "Platform Admin",
      passwordHash: await hashPassword(password),
      roleId: adminRole.id,
      status: "ACTIVE",
      emailVerifiedAt: new Date(),
      notificationPreferences: { create: {} },
    },
  });

  return `created (${user.username})`;
}

async function main(): Promise<void> {
  out("🌱 Seeding database…");

  const permissions = await seedPermissions(prisma);
  out(`  ✓ permissions: ${permissions}`);

  const roles = await seedRoles(prisma);
  out(`  ✓ roles: ${roles}`);

  const currencies = await seedCurrencies(prisma);
  out(`  ✓ currencies: ${currencies} (USD active/default, others inactive)`);

  const categories = await seedCategories(prisma);
  out(`  ✓ categories: ${categories}`);

  await seedPlans(prisma);
  out("  ✓ plans: skipped (admin-managed by design)");

  const adminStatus = await seedAdmin();
  out(`  ✓ admin user: ${adminStatus}`);

  // Inside main(), after categories:
  const settingsStatus = await seedSettings(prisma);
  out(`  ✓ platform settings: ${settingsStatus}`);

  out("✅ Seed complete.");
}

main()
  .catch((error) => {
    process.stderr.write(
      `❌ Seed failed: ${error instanceof Error ? error.message : String(error)}\n`,
    );
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
