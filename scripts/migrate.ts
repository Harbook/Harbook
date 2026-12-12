import "dotenv/config";
import { execSync } from "node:child_process";

/**
 * Runs database migrations safely.
 * Usage: `npm run migrate`
 */

const out = (message: string) => process.stdout.write(`${message}\n`);
const err = (message: string) => process.stderr.write(`${message}\n`);

function run(command: string): void {
  out(`\n$ ${command}\n`);
  execSync(command, { stdio: "inherit" });
}

function main(): void {
  out("\n🗄️  Running database migrations...\n");

  try {
    run("npx prisma migrate deploy");
    run("npx prisma generate");
    out("\n✅ Migrations complete!\n");
  } catch (error) {
    err("\n❌ Migration failed:");

    err(error instanceof Error ? error.message : String(error));

    process.exit(1);
  }
}

main();
