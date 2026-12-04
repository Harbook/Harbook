import { prisma } from "@/server/database/prisma";
import { createLogger } from "@/server/core/logger";

const logger = createLogger("bot:config");

/**
 * Dynamic bot configuration stored in DB.
 * Admin can change bot name, avatar, behavior from the UI.
 * GitHub reads this via API when posting comments/reviews.
 */

export interface BotConfig {
  name: string;
  avatarUrl: string;
  enabled: boolean;
  autoReviewEnabled: boolean;
  autoMergeEnabled: boolean;
  securityScanEnabled: boolean;
  coverageThreshold: number;
  maxPrSize: number;
  welcomeMessage: string;
  reviewTemplate: string;
  updatedAt: string | null;
}

const DEFAULTS: BotConfig = {
  name: "Harbook Bot",
  avatarUrl:
    "https://avatars.githubusercontent.com/u/358972107?s=400&u=5042b96c70333d4d23716b17e31e26d3d3d34351&v=4",
  enabled: true,
  autoReviewEnabled: true,
  autoMergeEnabled: false,
  securityScanEnabled: true,
  coverageThreshold: 60,
  maxPrSize: 500,
  welcomeMessage: "👋 Thanks for your contribution! Harbook Bot will review this PR shortly.",
  reviewTemplate:
    "## 🤖 {{botName}} Review\n\n{{results}}\n\n---\n*Automated review by {{botName}}*",
  updatedAt: null,
};

let cache: { value: BotConfig; expiresAt: number } | null = null;
const CACHE_TTL = 30_000; // 30 seconds

export async function getBotConfig(forceRefresh = false): Promise<BotConfig> {
  if (!forceRefresh && cache && cache.expiresAt > Date.now()) return cache.value;

  const row = await prisma.setting.findUnique({ where: { key: "bot_config" } });

  if (!row) {
    cache = { value: DEFAULTS, expiresAt: Date.now() + CACHE_TTL };
    return DEFAULTS;
  }

  const stored = (row.value ?? {}) as Partial<BotConfig>;
  const config: BotConfig = {
    ...DEFAULTS,
    ...stored,
    updatedAt: row.updatedAt?.toISOString() ?? null,
  };

  cache = { value: config, expiresAt: Date.now() + CACHE_TTL };
  return config;
}

export async function updateBotConfig(
  input: Partial<BotConfig>,
  actorId: string,
): Promise<BotConfig> {
  const current = await getBotConfig(true);
  const next: BotConfig = {
    ...current,
    ...input,
    updatedAt: new Date().toISOString(),
  };

  await prisma.setting.upsert({
    where: { key: "bot_config" },
    update: {
      value: next as never,
      description: "Harbook Bot configuration",
      updatedById: actorId,
    },
    create: {
      key: "bot_config",
      value: next as never,
      description: "Harbook Bot configuration",
      updatedById: actorId,
    },
  });

  cache = null; // Invalidate cache
  logger.info({ actorId, changes: Object.keys(input) }, "Bot config updated");

  return next;
}

export function invalidateBotCache(): void {
  cache = null;
}
