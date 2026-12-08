import { z } from "zod";

/**
 * Centralized, validated environment configuration.
 * - `env`       → server-only (never import in client components)
 * - `publicEnv` → safe for client components (NEXT_PUBLIC_* only)
 *
 * Set SKIP_ENV_VALIDATION=1 to bypass validation during CI builds
 * that run without secrets configured.
 */

const bool = (def: "true" | "false") =>
  z
    .enum(["true", "false"])
    .default(def)
    .transform((v) => v === "true");

const int = (def: number) => z.coerce.number().int().nonnegative().default(def);

const serverSchema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),

    // Database (single PostgreSQL database)
    DATABASE_URL: z.string().min(1, "DATABASE_URL is required"),
    DIRECT_URL: z.string().min(1).optional(),

    // Auth
    JWT_ACCESS_SECRET: z.string().min(32, "JWT_ACCESS_SECRET must be >= 32 chars"),
    JWT_REFRESH_SECRET: z.string().min(32, "JWT_REFRESH_SECRET must be >= 32 chars"),
    TOKEN_HASH_SECRET: z.string().min(32, "TOKEN_HASH_SECRET must be >= 32 chars"),
    ACCESS_TOKEN_TTL_SECONDS: int(900),
    REFRESH_TOKEN_TTL_SECONDS: int(2_592_000),
    CREDENTIALS_ENCRYPTION_KEY: z.string().min(32).optional(),

    // OAuth
    GOOGLE_CLIENT_ID: z.string().optional(),
    GOOGLE_CLIENT_SECRET: z.string().optional(),
    GITHUB_CLIENT_ID: z.string().optional(),
    GITHUB_CLIENT_SECRET: z.string().optional(),
    GITLAB_CLIENT_ID: z.string().optional(),
    GITLAB_CLIENT_SECRET: z.string().optional(),
    BITBUCKET_CLIENT_ID: z.string().optional(),
    BITBUCKET_CLIENT_SECRET: z.string().optional(),
    SALESFORCE_CLIENT_ID: z.string().optional(),
    SALESFORCE_CLIENT_SECRET: z.string().optional(),
    SALESFORCE_INSTANCE_URL: z.string().url().default("https://harbook.my.salesforce.com"),
    // Stripe
    STRIPE_SECRET_KEY: z.string().optional(),
    STRIPE_WEBHOOK_SECRET: z.string().optional(),
    STRIPE_CONNECT_WEBHOOK_SECRET: z.string().optional(),
    PLATFORM_FEE_BPS: int(2000),
    PAYOUT_MIN_CENTS: int(5000),

    // AI — text (Hugging Face primary, Anthropic fallback)
    AI_PRIMARY_PROVIDER: z.enum(["huggingface", "anthropic"]).default("huggingface"),
    HF_TOKEN: z.string().optional(),
    HF_BASE_URL: z.string().url().default("https://router.huggingface.co/v1"),
    HF_MODEL: z.string().default("Qwen/Qwen2.5-7B-Instruct"),
    HF_MAX_OUTPUT_TOKENS: int(4096),
    HF_TIMEOUT_MS: int(60_000),
    ANTHROPIC_API_KEY: z.string().optional(),
    ANTHROPIC_MODEL: z.string().default("claude-sonnet-4-5"),
    AI_FREE_MONTHLY_REQUESTS: int(20),
    AI_FREE_MONTHLY_TOKENS: int(60_000),
    // AI — cover images (SDXL)
    HF_IMAGE_MODEL: z.string().default("stabilityai/stable-diffusion-xl-base-1.0"),
    HF_IMAGE_BASE_URL: z.string().url().default("https://api-inference.huggingface.co"),
    HF_IMAGE_TIMEOUT_MS: int(60_000),
    COVER_THUMBNAIL_WIDTH: int(400),
    COVER_THUMBNAIL_HEIGHT: int(600),

    // PDF — external WeasyPrint service (pdf-lib fallback when unset)
    WEASYPRINT_BASE_URL: z.string().url().optional(),
    WEASYPRINT_API_KEY: z.string().optional(),
    PDF_PAGE_SIZE: z.string().default("A5"),
    PDF_MARGIN_MM: int(20),

    // Email
    EMAIL_PROVIDER: z.enum(["resend", "brevo", "smtp"]).default("brevo"),
    EMAIL_FROM: z.string().default("Harbook <yourharbook@@gmail.com>"),
    RESEND_API_KEY: z.string().optional(),
    BREVO_API_KEY: z.string().optional(),
    SMTP_HOST: z.string().optional(),
    SMTP_PORT: int(587),
    SMTP_SECURE: bool("false"),
    SMTP_USER: z.string().optional(),
    SMTP_PASS: z.string().optional(),

    // Storage
    STORAGE_PROVIDER: z.enum(["cloudinary", "s3"]).default("cloudinary"),
    CLOUDINARY_CLOUD_NAME: z.string().optional(),
    CLOUDINARY_API_KEY: z.string().optional(),
    CLOUDINARY_API_SECRET: z.string().optional(),
    S3_REGION: z.string().default("auto"),
    S3_ENDPOINT: z.string().optional(),
    S3_BUCKET: z.string().optional(),
    S3_ACCESS_KEY_ID: z.string().optional(),
    S3_SECRET_ACCESS_KEY: z.string().optional(),
    S3_PUBLIC_HOST: z.string().optional(),
    S3_FORCE_PATH_STYLE: bool("false"),
    UPLOAD_MAX_IMAGE_MB: int(5),
    UPLOAD_MAX_FILE_MB: int(25),

    // Rate limiting
    UPSTASH_REDIS_REST_URL: z.string().optional(),
    UPSTASH_REDIS_REST_TOKEN: z.string().optional(),

    // Jobs
    CRON_SECRET: z.string().min(16, "CRON_SECRET must be >= 16 chars"),

    // Observability (extend existing section)
    SENTRY_DSN: z.string().url().optional().or(z.literal("")),
    SENTRY_ORG: z.string().optional(),
    SENTRY_PROJECT: z.string().optional(),
    SENTRY_AUTH_TOKEN: z.string().optional(),
    LOG_LEVEL: z.enum(["debug", "info", "warn", "error"]).default("info"),
    // Features
    FEATURE_AI: bool("true"),
    FEATURE_MARKETPLACE: bool("true"),
    FEATURE_WALLET: bool("true"),
    FEATURE_MESSAGING: bool("true"),
    FEATURE_FEED: bool("true"),
    // GitHub Bot
    GITHUB_TOKEN: z.string().optional(),
    GITHUB_WEBHOOK_SECRET: z.string().optional(),
    GITHUB_REPO_OWNER: z.string().optional(),
    GITHUB_REPO_NAME: z.string().optional(),

    // Seed
    SEED_ADMIN_EMAIL: z.string().email().default("admin@example.com"),
    SEED_ADMIN_PASSWORD: z.string().min(8).default("ChangeMe123!"),
  })
  .superRefine((val, ctx) => {
    if (val.NODE_ENV === "production") {
      const secrets: Array<[string, string | undefined]> = [
        ["JWT_ACCESS_SECRET", val.JWT_ACCESS_SECRET],
        ["JWT_REFRESH_SECRET", val.JWT_REFRESH_SECRET],
        ["TOKEN_HASH_SECRET", val.TOKEN_HASH_SECRET],
        ["CRON_SECRET", val.CRON_SECRET],
        ["CREDENTIALS_ENCRYPTION_KEY", val.CREDENTIALS_ENCRYPTION_KEY],
      ];
      for (const [name, value] of secrets) {
        if (value?.startsWith("dev-only")) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: `${name} uses a dev-only placeholder. Generate a real secret for production.`,
          });
        }
      }
    }
  });

const clientSchema = z.object({
  NEXT_PUBLIC_APP_URL: z.string().url().default("http://localhost:3000"),
  NEXT_PUBLIC_SENTRY_DSN: z.string().url().optional().or(z.literal("")),
  NEXT_PUBLIC_APP_NAME: z.string().default("Harbook"),
  NEXT_PUBLIC_DEFAULT_LOCALE: z.string().default("en"),
  NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY: z.string().optional(),
});

export type ServerEnv = z.infer<typeof serverSchema>;
export type PublicEnv = z.infer<typeof clientSchema>;

// Treat empty strings as undefined so `.optional()` works with blank env vars.
const raw: Record<string, string | undefined> = Object.fromEntries(
  Object.entries(process.env).filter(([, v]) => v !== undefined && v !== ""),
);

const skipValidation =
  process.env.SKIP_ENV_VALIDATION === "1" || process.env.SKIP_ENV_VALIDATION === "true";

function parseServer(): ServerEnv {
  // Skip validation only for CI builds — the cast goes through `unknown` because
  // the raw shape is intentionally looser than the validated shape.
  if (skipValidation) return raw as unknown as ServerEnv;
  const result = serverSchema.safeParse(raw);
  if (!result.success) {
    const issues = result.error.issues
      .map((i) => `  - ${i.path.join(".")}: ${i.message}`)
      .join("\n");
    throw new Error(`❌ Invalid server environment variables:\n${issues}`);
  }
  return result.data;
}

function parseClient(): PublicEnv {
  const clientRaw = {
    NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL,
    NEXT_PUBLIC_APP_NAME: process.env.NEXT_PUBLIC_APP_NAME,
    NEXT_PUBLIC_DEFAULT_LOCALE: process.env.NEXT_PUBLIC_DEFAULT_LOCALE,
    NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY: process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY,
    NEXT_PUBLIC_SENTRY_DSN: process.env.NEXT_PUBLIC_SENTRY_DSN,
  };
  if (skipValidation) return clientRaw as unknown as PublicEnv;
  const result = clientSchema.safeParse(clientRaw);
  if (!result.success) {
    const issues = result.error.issues
      .map((i) => `  - ${i.path.join(".")}: ${i.message}`)
      .join("\n");
    throw new Error(`❌ Invalid public environment variables:\n${issues}`);
  }
  return result.data;
}

const isServer = typeof window === "undefined";

/** Server-only env. Importing this in a client component is a bug. */
export const env: ServerEnv = isServer ? parseServer() : ({} as ServerEnv);

/** Safe to use anywhere (client + server). */
export const publicEnv: PublicEnv = parseClient();
