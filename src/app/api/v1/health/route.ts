import { NextResponse } from "next/server";
import { prisma } from "@/server/database/prisma";
import { env } from "@/config/env";
import { cloudinaryProvider } from "@/server/storage/cloudinary.provider";
import { s3Provider } from "@/server/storage/s3.provider";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const startedAt = Date.now();

/** Liveness + readiness probe for monitors and the deployment verifier. */
export async function GET(): Promise<NextResponse> {
  const checks: Record<string, "ok" | "down" | "unconfigured"> = {};

  try {
    await prisma.$queryRaw`SELECT 1`;
    checks.database = "ok";
  } catch {
    checks.database = "down";
  }

  checks.storage =
    cloudinaryProvider.isConfigured() || s3Provider.isConfigured() ? "ok" : "unconfigured";
  checks.ai = env.HF_TOKEN || env.ANTHROPIC_API_KEY ? "ok" : "unconfigured";
  checks.email =
    env.RESEND_API_KEY || env.BREVO_API_KEY || env.SMTP_HOST ? "ok" : "unconfigured";
  checks.pdf = env.WEASYPRINT_BASE_URL ? "ok" : "unconfigured";

  const healthy = checks.database === "ok";

  return NextResponse.json(
    {
      status: healthy ? "ok" : "degraded",
      version: process.env.npm_package_version ?? "1.0.0",
      environment: env.NODE_ENV,
      uptimeSeconds: Math.round((Date.now() - startedAt) / 1000),
      timestamp: new Date().toISOString(),
      checks,
    },
    {
      status: healthy ? 200 : 503,
      headers: { "cache-control": "no-store" },
    },
  );
}