import "dotenv/config";
import { execSync } from "node:child_process";

/**
 * Runs database migrations safely.
 * Usage: `npm run migrate`
 */

function run(command: string) {
  console.log(`\n$ ${command}\n`);
  execSync(command, { stdio: "inherit" });
}

function main() {
  console.log("\n🗄️  Running database migrations...\n");

  try {
    run("npx prisma migrate deploy");
    run("npx prisma generate");
    console.log("\n✅ Migrations complete!\n");
  } catch (error) {
    console.error("\n❌ Migration failed:", error);
    process.exit(1);
  }
}

main();
