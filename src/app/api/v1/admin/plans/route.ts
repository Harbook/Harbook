import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { created, paginated } from "@/server/core/response";
import { paginationQuerySchema, parseBody, parseQuery, z } from "@/server/core/validation";
import { createPlan, listPlans } from "@/server/subscriptions/plans.service";
import { PLAN_FEATURE_CATALOG } from "@/config/features";

const featureKeys = PLAN_FEATURE_CATALOG.map((f) => f.key) as [string, ...string[]];

const createSchema = z.object({
  key: z.string().trim().min(2).max(40),
  name: z.string().trim().min(1).max(120),
  description: z.string().max(500).nullish(),
  features: z.array(z.enum(featureKeys)).default([]),
  aiMonthlyRequests: z.coerce.number().int().min(0).default(20),
  aiMonthlyTokens: z.coerce.number().int().min(0).default(50_000),
  maxBooks: z.coerce.number().int().min(0).default(1),
  maxDrafts: z.coerce.number().int().min(0).default(10),
  platformFeeBps: z.coerce.number().int().min(0).max(10_000).default(2000),
  trialDays: z.coerce.number().int().min(0).max(365).default(0),
  isFeatured: z.boolean().default(false),
  isActive: z.boolean().default(true),
  sortOrder: z.coerce.number().int().min(0).default(0),
  prices: z
    .array(
      z.object({
        currencyCode: z.string().length(3),
        interval: z.enum(["MONTH", "YEAR"]),
        amountCents: z.coerce.number().int().min(0),
      }),
    )
    .max(50)
    .default([]),
});

export const GET = withApi(
  async (req: NextRequest) => {
    const query = parseQuery(
      req,
      paginationQuerySchema.extend({ activeOnly: z.coerce.boolean().optional() }),
    );
    const result = await listPlans(query);
    return paginated(result.items, result.meta);
  },
  { auth: true, permissions: ["admin:finance"] },
);

export const POST = withApi(
  async (req: NextRequest) => {
    const input = await parseBody(req, createSchema);
    const plan = await createPlan(input);
    return created({ plan });
  },
  {
    auth: true,
    permissions: ["admin:finance"],
    rateLimit: { limit: 30, windowSeconds: 60, name: "admin:plans:create" },
  },
);
