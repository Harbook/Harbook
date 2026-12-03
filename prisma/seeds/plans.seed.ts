import type { PrismaClient } from "@prisma/client";

/**
 * INTENTIONAL NO-OP.
 * Subscription plans are fully admin-managed (name, features, limits, and
 * per-currency/interval prices). Seeding preset plans would contradict the
 * product requirement, so this file deliberately creates nothing.
 *
 * Admins build plans at: /admin/settings → Plans.
 */
export async function seedPlans(_prisma: PrismaClient): Promise<number> {
  return 0;
}
