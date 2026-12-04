import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { getBotConfig } from "@/server/bot/bot-config.service";

/** Public endpoint for GitHub Actions to fetch current bot config */
export const GET = withApi(async () => {
  const config = await getBotConfig();
  return ok({
    name: config.name,
    avatarUrl: config.avatarUrl,
    enabled: config.enabled,
    autoReviewEnabled: config.autoReviewEnabled,
    autoMergeEnabled: config.autoMergeEnabled,
    securityScanEnabled: config.securityScanEnabled,
    coverageThreshold: config.coverageThreshold,
  });
});
