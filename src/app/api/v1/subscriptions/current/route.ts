import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { created, ok } from "@/server/core/response";
import { paginationQuerySchema, parseBody, parseQuery, z } from "@/server/core/validation";
import {
  cancelSubscription,
  getCurrentSubscription,
  listMySubscriptions,
  subscribe,
} from "@/server/subscriptions/subscription.service";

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

/**
 * `z.coerce.boolean()` turns any non-empty string into true, so `?all=false`
 * used to return the full history. Parse the flag explicitly instead.
 */
const listQuerySchema = paginationQuerySchema.extend({
  all: z
    .enum(["true", "false", "1", "0"])
    .optional()
    .transform((value) => value === "true" || value === "1"),
});

/**
 * Returns the active subscription plus the recent history in one round trip.
 * `subscription` and `current` are the same object: two keys are kept so the
 * billing settings card and the subscriptions page can both read this route.
 */
export const GET = withApi(async (req: NextRequest, { auth }) => {
  const query = parseQuery(req, listQuerySchema);
  const [current, history] = await Promise.all([
    getCurrentSubscription(auth!.userId),
    listMySubscriptions(auth!.userId, {
      page: query.page,
      pageSize: query.all ? query.pageSize : 20,
    }),
  ]);

  return ok({
    subscription: current,
    current,
    subscriptions: history.items,
    meta: history.meta,
  });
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
