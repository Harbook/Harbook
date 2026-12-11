import { prisma } from "@/server/database/prisma";
import { env } from "@/config/env";
import { createLogger } from "@/server/core/logger";

const logger = createLogger("database:health");

export interface DbHealth {
  ok: boolean;
  latencyMs: number;
  error: string | null;
}

/** Pings the database with a cheap query and reports latency. */
export async function checkDatabaseHealth(): Promise<DbHealth> {
  const started = Date.now();
  try {
    await prisma.$queryRaw`SELECT 1`;
    return { ok: true, latencyMs: Date.now() - started, error: null };
  } catch (error) {
    const message = error instanceof Error ? error.message.slice(0, 200) : "unknown";
    logger.warn({ err: error }, "Database health check failed");
    return { ok: false, latencyMs: Date.now() - started, error: message };
  }
}

export interface EnvironmentHealth {
  nodeEnv: string;
  databaseUrl: "configured" | "missing";
  directUrl: "configured" | "missing";
  jwtSecrets: "configured" | "missing" | "dev-only";
  stripeKey: "configured" | "missing";
  hfToken: "configured" | "missing";
  storageProvider: string;
  emailProvider: string;
  weasyprint: "configured" | "missing";
}

export function getEnvironmentHealth(): EnvironmentHealth {
  const jwtDevOnly =
    env.JWT_ACCESS_SECRET?.startsWith("dev-only") ||
    env.JWT_REFRESH_SECRET?.startsWith("dev-only") ||
    env.TOKEN_HASH_SECRET?.startsWith("dev-only");

  return {
    nodeEnv: env.NODE_ENV,
    databaseUrl: env.DATABASE_URL ? "configured" : "missing",
    directUrl: env.DIRECT_URL ? "configured" : "missing",
    jwtSecrets: jwtDevOnly ? "dev-only" : env.JWT_ACCESS_SECRET ? "configured" : "missing",
    stripeKey: env.STRIPE_SECRET_KEY ? "configured" : "missing",
    hfToken: env.HF_TOKEN ? "configured" : "missing",
    storageProvider: env.STORAGE_PROVIDER,
    emailProvider: env.EMAIL_PROVIDER,
    weasyprint: env.WEASYPRINT_BASE_URL ? "configured" : "missing",
  };
}
