/**
 * Catalog of plan features & limits that admins toggle when building plans.
 * Client-safe. The code checks these keys; admins choose which to enable.
 */

export const PLAN_FEATURE_CATALOG = [
  { key: "ai.suggest", labelKey: "planFeatures.aiSuggest", group: "ai" },
  { key: "ai.cover", labelKey: "planFeatures.aiCover", group: "ai" },
  { key: "export.pdf", labelKey: "planFeatures.exportPdf", group: "export" },
  { key: "export.epub", labelKey: "planFeatures.exportEpub", group: "export" },
  { key: "export.docx", labelKey: "planFeatures.exportDocx", group: "export" },
  { key: "marketplace.sell", labelKey: "planFeatures.sellOnMarketplace", group: "commerce" },
  { key: "content.subscribers", labelKey: "planFeatures.subscriberContent", group: "content" },
  { key: "analytics.advanced", labelKey: "planFeatures.advancedAnalytics", group: "analytics" },
  { key: "support.priority", labelKey: "planFeatures.prioritySupport", group: "support" },
] as const;

export type PlanFeatureKey = (typeof PLAN_FEATURE_CATALOG)[number]["key"];

export const PLAN_LIMIT_CATALOG = [
  {
    key: "aiMonthlyRequests",
    labelKey: "planLimits.aiMonthlyRequests",
    min: 0,
    max: 1_000_000,
    default: 20,
  },
  {
    key: "aiMonthlyTokens",
    labelKey: "planLimits.aiMonthlyTokens",
    min: 0,
    max: 100_000_000,
    default: 50_000,
  },
  { key: "maxBooks", labelKey: "planLimits.maxBooks", min: 0, max: 100_000, default: 1 },
  { key: "maxDrafts", labelKey: "planLimits.maxDrafts", min: 0, max: 1_000_000, default: 10 },
  {
    key: "platformFeeBps",
    labelKey: "planLimits.platformFeeBps",
    min: 0,
    max: 10_000,
    default: 2000,
  },
] as const;

export type PlanLimitKey = (typeof PLAN_LIMIT_CATALOG)[number]["key"];

export interface PlanLimits {
  aiMonthlyRequests: number;
  aiMonthlyTokens: number;
  maxBooks: number;
  maxDrafts: number;
  platformFeeBps: number;
}

/** Check whether a plan's features JSON array includes a feature key. */
export function hasFeature(features: unknown, key: PlanFeatureKey): boolean {
  return Array.isArray(features) && features.includes(key);
}
