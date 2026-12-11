import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { noContent, ok } from "@/server/core/response";
import { idParamSchema, parseBody, parseParams, z } from "@/server/core/validation";
import {
  addPlanPrice,
  deletePlan,
  deletePlanPrice,
  getPlan,
  updatePlan,
} from "@/server/subscriptions/plans.service";
import { PLAN_FEATURE_CATALOG } from "@/config/features";

type Params = { id: string };

const featureKeys = PLAN_FEATURE_CATALOG.map((f) => f.key) as [string, ...string[]];

const updateSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  description: z.string().max(500).nullish(),
  features: z.array(z.enum(featureKeys)).optional(),
  aiMonthlyRequests: z.coerce.number().int().min(0).optional(),
  aiMonthlyTokens: z.coerce.number().int().min(0).optional(),
  maxBooks: z.coerce.number().int().min(0).optional(),
  maxDrafts: z.coerce.number().int().min(0).optional(),
  platformFeeBps: z.coerce.number().int().min(0).max(10_000).optional(),
  trialDays: z.coerce.number().int().min(0).max(365).optional(),
  isFeatured: z.boolean().optional(),
  isActive: z.boolean().optional(),
  sortOrder: z.coerce.number().int().min(0).optional(),
});

const addPriceSchema = z.object({
  currencyCode: z.string().length(3),
  interval: z.enum(["MONTH", "YEAR"]),
  amountCents: z.coerce.number().int().min(0),
});

const deletePriceSchema = z.object({
  priceId: z.string().min(1).max(64),
});

export const GET = withApi<Params>(
  async (_req: NextRequest, { params }) => {
    const { id } = parseParams(params, idParamSchema);
    return ok({ plan: await getPlan(id) });
  },
  { auth: true, permissions: ["admin:finance"] },
);

export const PATCH = withApi<Params>(
  async (req: NextRequest, { params }) => {
    const { id } = parseParams(params, idParamSchema);
    const input = await parseBody(req, updateSchema);
    return ok({ plan: await updatePlan(id, input) });
  },
  {
    auth: true,
    permissions: ["admin:finance"],
    rateLimit: { limit: 60, windowSeconds: 60, name: "admin:plans:update" },
  },
);

export const DELETE = withApi<Params>(
  async (_req: NextRequest, { params }) => {
    const { id } = parseParams(params, idParamSchema);
    await deletePlan(id);
    return noContent();
  },
  { auth: true, permissions: ["admin:finance"] },
);

export const PUT = withApi<Params>(
  async (req: NextRequest, { params }) => {
    const { id } = parseParams(params, idParamSchema);
    const body = await parseBody(req, z.union([addPriceSchema, deletePriceSchema]));
    if ("priceId" in body) {
      await deletePlanPrice(body.priceId);
      return ok({ deleted: true });
    }
    const price = await addPlanPrice(id, body);
    return ok({ price });
  },
  {
    auth: true,
    permissions: ["admin:finance"],
    rateLimit: { limit: 30, windowSeconds: 60, name: "admin:plans:prices" },
  },
);
