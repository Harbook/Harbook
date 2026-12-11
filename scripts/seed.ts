import "dotenv/config";

/**
 * Safe seed runner: refuses to run against production unless --force.
 *   npm run db:seed
 *   tsx scripts/seed.ts --force
 */
async function main(): Promise<void> {
  const force = process.argv.includes("--force");

  if (process.env.NODE_ENV === "production" && !force) {
    process.stderr.write(
      "❌ NODE_ENV=production. Re-run with --force if you really intend to seed production.\n",
    );
    process.exit(1);
  }

  await import("../prisma/seed");
}

void main();
