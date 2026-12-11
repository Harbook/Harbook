import "dotenv/config";

/**
 * Validates required env vars and reports which optional integrations are
 * configured. Exit code 1 only when required configuration is invalid.
 *   npm run check-env
 */

const out = (message: string) => process.stdout.write(`${message}\n`);
const err = (message: string) => process.stderr.write(`${message}\n`);

interface Integration {
  label: string;
  configured: boolean;
  note?: string;
}

async function main(): Promise<void> {
  let env: Record<string, unknown>;

  try {
    // Never name this binding `module`: it shadows the CommonJS module object
    // and trips @next/next/no-assign-module-variable.
    const envModule = await import("../src/config/env");
    env = envModule.env as unknown as Record<string, unknown>;
  } catch (error) {
    err(error instanceof Error ? error.message : String(error));
    process.exit(1);
    return;
  }

  const has = (key: string): boolean => {
    const value = env[key];
    return typeof value === "string" ? value.length > 0 : Boolean(value);
  };

  out("✅ Required environment variables are valid.\n");
  out("Integrations:");

  const integrations: Integration[] = [
    {
      label: "Stripe payments",
      configured: has("STRIPE_SECRET_KEY"),
      note: "needed for checkout/payouts",
    },
    { label: "Stripe webhooks", configured: has("STRIPE_WEBHOOK_SECRET") },
    { label: "Hugging Face (text)", configured: has("HF_TOKEN"), note: "AI suggestions" },
    { label: "Hugging Face (images)", configured: has("HF_TOKEN"), note: "cover generation" },
    { label: "Anthropic fallback", configured: has("ANTHROPIC_API_KEY") },
    {
      label: "WeasyPrint service",
      configured: has("WEASYPRINT_BASE_URL"),
      note: "pdf-lib fallback otherwise",
    },
    {
      label: `Email (${String(env.EMAIL_PROVIDER)})`,
      configured: has("RESEND_API_KEY") || has("BREVO_API_KEY") || has("SMTP_HOST"),
      note: "dev logs emails when unset",
    },
    {
      label: `Storage (${String(env.STORAGE_PROVIDER)})`,
      configured:
        env.STORAGE_PROVIDER === "cloudinary"
          ? has("CLOUDINARY_CLOUD_NAME") &&
            has("CLOUDINARY_API_KEY") &&
            has("CLOUDINARY_API_SECRET")
          : has("S3_BUCKET") && has("S3_ACCESS_KEY_ID"),
    },
    { label: "Google OAuth", configured: has("GOOGLE_CLIENT_ID") && has("GOOGLE_CLIENT_SECRET") },
    { label: "GitHub OAuth", configured: has("GITHUB_CLIENT_ID") && has("GITHUB_CLIENT_SECRET") },
    {
      label: "Upstash rate limiting",
      configured: has("UPSTASH_REDIS_REST_URL") && has("UPSTASH_REDIS_REST_TOKEN"),
    },
    { label: "Sentry", configured: has("SENTRY_DSN") },
    { label: "Gateway credential encryption", configured: has("CREDENTIALS_ENCRYPTION_KEY") },
  ];

  for (const item of integrations) {
    const mark = item.configured ? "✓" : "–";
    out(`  ${mark} ${item.label}${item.note ? `  (${item.note})` : ""}`);
  }

  const warnings: string[] = [];
  const databaseUrl = String(env.DATABASE_URL ?? "");
  const directUrl = String(env.DIRECT_URL ?? "");

  if (databaseUrl.includes("channel_binding")) {
    warnings.push("DATABASE_URL contains channel_binding — remove it (driver compatibility).");
  }
  if (!directUrl) {
    warnings.push("DIRECT_URL is not set — Prisma migrations need a non-pooled connection.");
  } else if (directUrl.includes("-pooler")) {
    warnings.push("DIRECT_URL points at the pooler — use the direct (non-pooled) host.");
  }
  if (env.NODE_ENV === "production" && !has("UPSTASH_REDIS_REST_URL")) {
    warnings.push("Production without Upstash: rate limiting falls back to per-instance memory.");
  }
  if (env.NODE_ENV === "production" && !has("CREDENTIALS_ENCRYPTION_KEY")) {
    warnings.push(
      "CREDENTIALS_ENCRYPTION_KEY missing — admin gateway credentials cannot be stored.",
    );
  }

  if (warnings.length > 0) {
    out("\n⚠️  Warnings:");
    for (const warning of warnings) out(`  - ${warning}`);
  }

  out("");
}

void main();
