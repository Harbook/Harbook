import { randomBytes } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

/**
 * Generates production-grade secrets.
 *   npm run secrets            → print only
 *   npm run secrets -- --write → update .env (fills empty/dev-only values)
 *   npm run secrets -- --write --force → overwrite existing values
 * Never commit or share the output.
 */

const SECRET_BYTES: Record<string, number> = {
  JWT_ACCESS_SECRET: 48,
  JWT_REFRESH_SECRET: 48,
  TOKEN_HASH_SECRET: 48,
  CREDENTIALS_ENCRYPTION_KEY: 32,
  CRON_SECRET: 32,
};

const out = (message: string) => process.stdout.write(`${message}\n`);

function shouldReplace(current: string | undefined, force: boolean): boolean {
  if (force) return true;
  if (!current) return true;
  const value = current.replace(/^["']|["']$/g, "");
  return value.length === 0 || value.startsWith("dev-only");
}

/**
 * CHANGE (security/race): read the file unconditionally and treat ENOENT as an
 * empty string. The previous `existsSync()` + `readFileSync()` sequence was
 * racy: another process could delete the file between the two calls and cause
 * `readFileSync` to throw.
 */
function readEnvFile(path: string): string {
  try {
    return readFileSync(path, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return "";
    throw error;
  }
}

function main(): void {
  const args = process.argv.slice(2);
  const write = args.includes("--write");
  const force = args.includes("--force");

  const generated = Object.entries(SECRET_BYTES).map(([key, bytes]) => ({
    key,
    value: randomBytes(bytes).toString("hex"),
  }));

  if (!write) {
    out("# Add these to your environment (Vercel → Settings → Environment Variables):");
    for (const { key, value } of generated) out(`${key}="${value}"`);
    out("\n# Tip: npm run secrets -- --write  (updates your local .env)");
    return;
  }

  const envPath = resolve(process.cwd(), ".env");
  let content = readEnvFile(envPath);
  let changed = 0;

  for (const { key, value } of generated) {
    const pattern = new RegExp(`^${key}=(.*)$`, "m");
    const match = content.match(pattern);

    if (match) {
      if (!shouldReplace(match[1]?.trim(), force)) {
        out(`  – ${key}: kept (already set; use --force to overwrite)`);
        continue;
      }
      content = content.replace(pattern, `${key}="${value}"`);
    } else {
      content += `${content.endsWith("\n") || content.length === 0 ? "" : "\n"}${key}="${value}"\n`;
    }
    changed++;
    out(`  ✓ ${key}: written`);
  }

  writeFileSync(envPath, content, "utf8");
  out(`\n✅ .env updated (${changed} secret(s)). Keep this file private.`);
}

main();
