import { createLogger } from "@/server/core/logger";
import { processApprovedPayouts } from "@/server/wallet/cron";

const logger = createLogger("cron:wallet-payout");

export async function runWalletPayout(): Promise<{ processed: number; failed: number }> {
  try {
    const result = await processApprovedPayouts();
    logger.info(result, "Wallet payout cron completed");
    return result;
  } catch (error) {
    logger.error({ err: error }, "Wallet payout cron crashed");
    throw error;
  }
}
