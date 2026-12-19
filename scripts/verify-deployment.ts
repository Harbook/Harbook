import "dotenv/config";
import { prisma } from "../src/server/database/prisma";

/**
 * Post-deploy smoke test.
 *   npm run verify-deploy
 * Checks required env, database reachability, the public health endpoint and
 * optional integrations. Exits non-zero when a required check fails.
 */

const out = (line: string) => process.stdout.write(`${line}\n`);
const fail = (line: string) => process.stderr.write(`${line}\n`);

interface CheckResult {
  name: string;
  ok: boolean;
  detail: string;
  required: boolean;
}

async function main(): Promise<void> {
  const results: CheckResult[] = [];
  const baseUrl = (process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000").replace(/\/$/, "");

  // 1. Required environment.
  try {
    const { env } = await import("../src/config/env");
    results.push({
      name: "Environment",
      ok: true,
      detail: `NODE_ENV=${env.NODE_ENV}`,
      required: true,
    });
  } catch (error) {
    results.push({
      name: "Environment",
      ok: false,
      detail: error instanceof Error ? error.message.split("\n")[0]! : "invalid",
      required: true,
    });
  }

  // 2. Database.
  try {
    await prisma.$queryRaw`SELECT 1`;
    const users = await prisma.user.count();
    const roles = await prisma.role.count();
    results.push({
      name: "Database",
      ok: true,
      detail: `${users} users · ${roles} roles`,
      required: true,
    });
    if (roles === 0) {
      results.push({
        name: "Seed data",
        ok: false,
        detail: "No roles found — run npm run db:seed",
        required: true,
      });
    }
  } catch (error) {
    results.push({
      name: "Database",
      ok: false,
      detail: error instanceof Error ? error.message.slice(0, 120) : "unreachable",
      required: true,
    });
  }

  // 3. Public health endpoint.
  try {
    const response = await fetch(`${baseUrl}/api/v1/health`, { cache: "no-store" });
    const payload = (await response.json()) as { status?: string; checks?: Record<string, string> };
    results.push({
      name: "Health endpoint",
      ok: response.ok && payload.status === "ok",
      detail: `${response.status} · ${payload.status ?? "unknown"} · ${JSON.stringify(payload.checks ?? {})}`,
      required: true,
    });
  } catch (error) {
    results.push({
      name: "Health endpoint",
      ok: false,
      detail: error instanceof Error ? error.message.slice(0, 120) : "unreachable",
      required: true,
    });
  }

  // 4. Optional integrations.
  try {
    const { checkPdfService } = await import("../src/server/formatting/pdf.service");
    const pdf = await checkPdfService();
    results.push({
      name: "PDF engine",
      ok: pdf.reachable || !pdf.configured,
      detail: pdf.configured
        ? pdf.reachable
          ? `online (${pdf.latencyMs}ms)`
          : "configured but offline"
        : "built-in fallback",
      required: false,
    });
  } catch {
    results.push({ name: "PDF engine", ok: true, detail: "built-in fallback", required: false });
  }

  const storageConfigured = Boolean(
    (process.env.CLOUDINARY_CLOUD_NAME && process.env.CLOUDINARY_API_KEY) ||
    (process.env.S3_BUCKET && process.env.S3_ACCESS_KEY_ID),
  );
  results.push({
    name: "Storage",
    ok: storageConfigured,
    detail: storageConfigured ? "configured" : "not configured (uploads disabled)",
    required: false,
  });

  const aiConfigured = Boolean(process.env.HF_TOKEN || process.env.ANTHROPIC_API_KEY);
  results.push({
    name: "AI",
    ok: aiConfigured,
    detail: aiConfigured ? "configured" : "not configured",
    required: false,
  });

  // Report.
  out("\nDeployment verification");
  out("─".repeat(64));
  let failedRequired = 0;
  for (const result of results) {
    const mark = result.ok ? "✓" : result.required ? "✗" : "!";
    out(`${mark} ${result.name.padEnd(20)} ${result.detail}`);
    if (!result.ok && result.required) failedRequired += 1;
  }
  out("─".repeat(64));

  await prisma.$disconnect();

  if (failedRequired > 0) {
    fail(`\n${failedRequired} required check(s) failed.`);
    process.exit(1);
  }
  out("\nAll required checks passed.");
}

void main();
