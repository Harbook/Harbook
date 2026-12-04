import { env } from "@/config/env";
import { forbidden, quotaExceeded } from "@/server/core/errors";
import { hasFeature } from "@/config/features";
import { getCurrentSubscription } from "@/server/subscriptions/subscription.service";
import { aiRepository, currentPeriodStart } from "@/server/ai/ai.repository";

/**
 * Plan-aware AI quota.
 *
 * Free accounts use the platform defaults from env; subscribers use the limits
 * stored on their plan (admins edit these from /admin/plans). A plan that does
 * not include the `ai.suggest` feature blocks AI entirely for that subscriber.
 */

const FREE_TOKEN_CAP = env.AI_FREE_MONTHLY_TOKENS;

export interface QuotaSnapshot {
  periodStart: string;
  requestsUsed: number;
  requestsLimit: number;
  tokensUsed: number;
  tokensLimit: number;
  requestsRemaining: number;
  tokensRemaining: number;
  planKey: string | null;
  planName: string | null;
  provider: string;
  enabled: boolean;
  resetAt: string;
}

function nextPeriodStart(periodStart: Date): Date {
  return new Date(Date.UTC(periodStart.getUTCFullYear(), periodStart.getUTCMonth() + 1, 1));
}

export async function getQuota(userId: string): Promise<QuotaSnapshot> {
  const periodStart = currentPeriodStart();
  const [period, subscription] = await Promise.all([
    aiRepository.readPeriod(userId, periodStart),
    getCurrentSubscription(userId),
  ]);

  const requestsLimit = subscription?.limits.aiMonthlyRequests ?? env.AI_FREE_MONTHLY_REQUESTS;
  const tokensLimit = subscription?.limits.aiMonthlyTokens ?? FREE_TOKEN_CAP;

  const featureAllowed = subscription ? hasFeature(subscription.features, "ai.suggest") : true;
  const enabled =
    env.FEATURE_AI && featureAllowed && Boolean(env.HF_TOKEN || env.ANTHROPIC_API_KEY);

  const requestsUsed = period?.requestsUsed ?? 0;
  const tokensUsed = period?.tokensUsed ?? 0;

  return {
    periodStart: periodStart.toISOString(),
    requestsUsed,
    requestsLimit,
    tokensUsed,
    tokensLimit,
    requestsRemaining: Math.max(0, requestsLimit - requestsUsed),
    tokensRemaining: Math.max(0, tokensLimit - tokensUsed),
    planKey: subscription?.planKey ?? null,
    planName: subscription?.planName ?? null,
    provider: env.AI_PRIMARY_PROVIDER,
    enabled,
    resetAt: nextPeriodStart(periodStart).toISOString(),
  };
}

/** Throws before any provider call when the caller may not proceed. */
export async function assertQuota(userId: string, estimatedTokens: number): Promise<QuotaSnapshot> {
  if (!env.FEATURE_AI) throw forbidden("AI features are disabled on this platform.");

  const snapshot = await getQuota(userId);

  if (!env.HF_TOKEN && !env.ANTHROPIC_API_KEY) {
    throw forbidden("No AI provider is configured. Add a provider key in environment settings.");
  }
  if (snapshot.planKey && !snapshot.enabled) {
    throw forbidden("Your current plan does not include AI assistance.");
  }
  if (snapshot.requestsRemaining <= 0) {
    throw quotaExceeded("You have used all AI requests for this month.", {
      requestsLimit: snapshot.requestsLimit,
      resetAt: snapshot.resetAt,
    });
  }
  if (snapshot.tokensUsed + estimatedTokens > snapshot.tokensLimit) {
    throw quotaExceeded("This request would exceed your monthly AI token budget.", {
      tokensLimit: snapshot.tokensLimit,
      tokensRemaining: snapshot.tokensRemaining,
      resetAt: snapshot.resetAt,
    });
  }

  return snapshot;
}

export async function consumeQuota(userId: string, tokens: number) {
  return aiRepository.consume(userId, currentPeriodStart(), tokens);
}

export async function refundQuota(userId: string) {
  await aiRepository.refundRequest(userId, currentPeriodStart());
}
