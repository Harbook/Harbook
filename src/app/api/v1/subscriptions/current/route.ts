import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { created, ok } from "@/server/core/response";
import { parseBody, z } from "@/server/core/validation";
import {
  cancelSubscription,
  getCurrentSubscription,
  listMySubscriptions,
  subscribe,
} from "@/server/subscriptions/subscription.service";
import { paginationQuerySchema, parseQuery } from "@/server/core/validation";

const subscribeSchema = z.object({
  planId: z.string().min(1).max(64),
  interval: z.enum(["MONTH", "YEAR"]),
  currencyCode: z.string().length(3),
  locale: z.string().max(12).optional(),
});

const cancelSchema = z.object({
  subscriptionId: z.string().min(1).max(64),
  immediately: z.boolean().optional(),
});

export const GET = withApi(async (req: NextRequest, { auth }) => {
  const query = parseQuery(
    req,
    paginationQuerySchema.extend({ all: z.coerce.boolean().optional() }),
  );
  if (query.all) {
    const result = await listMySubscriptions(auth!.userId, query);
    return ok({ subscriptions: result.items, meta: result.meta });
  }
  const current = await getCurrentSubscription(auth!.userId);
  return ok({ subscription: current });
});

export const POST = withApi(
  async (req: NextRequest, { auth }) => {
    const input = await parseBody(req, subscribeSchema);
    const checkout = await subscribe(auth!.userId, input);
    return created({ checkout });
  },
  {
    auth: true,
    requireVerifiedEmail: true,
    rateLimit: { limit: 5, windowSeconds: 60, name: "subscriptions:subscribe" },
  },
);

export const DELETE = withApi(
  async (req: NextRequest, { auth }) => {
    const { subscriptionId, immediately } = await parseBody(req, cancelSchema);
    const subscription = await cancelSubscription(
      subscriptionId,
      auth!.userId,
      immediately ?? false,
    );
    return ok({ subscription });
  },
  { auth: true, rateLimit: { limit: 5, windowSeconds: 60, name: "subscriptions:cancel" } },
);
