import { PrismaClient } from "@prisma/client";

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

/**
 * Single Prisma instance per process. Next.js hot-reload would otherwise
 * spawn a new connection pool on every edit and exhaust the DB limit.
 *
 * Logging: we deliberately drop the `query` level in dev because printing
 * every SQL statement adds seconds to every request. If you ever need to
 * debug a specific query, run it via `prisma studio` or add a targeted
 * `prisma.$executeRaw` with your own console.log.
 */
export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    log:
      process.env.NODE_ENV === "development"
        ? ["warn", "error"]
        : ["warn", "error"],
  });

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}

export async function disconnectPrisma(): Promise<void> {
  await prisma.$disconnect();
}

export default prisma;