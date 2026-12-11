import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { parseQuery, z } from "@/server/core/validation";
import { notFound } from "@/server/core/errors";
import { contentRepository } from "@/server/content/content.repository";
import { hasActiveSubscription, hasEntitlement } from "@/server/content/entitlement.service";
import { hasPermission } from "@/config/permissions";

const querySchema = z.object({
  targetType: z.enum(["ARTICLE", "BOOK"]),
  targetId: z.string().min(1).max(64),
});

/** Access check without side effects (never increments view counters). */
export const GET = withApi(async (req: NextRequest, { auth }) => {
  const { targetType, targetId } = parseQuery(req, querySchema);

  const target =
    targetType === "ARTICLE"
      ? await contentRepository.findArticleById(targetId)
      : await contentRepository.findBookById(targetId);

  if (!target || target.status === "ARCHIVED") throw notFound("Content not found");

  const base = {
    targetType,
    targetId: target.id,
    access: target.access,
    priceCents: target.priceCents,
    currencyCode: target.currencyCode,
    published: target.status === "PUBLISHED",
  };

  if (auth?.userId === target.authorId) {
    return ok({ ...base, allowed: true, reason: "owner" as const });
  }
  if (hasPermission(auth?.permissions ?? [], "admin:content")) {
    return ok({ ...base, allowed: true, reason: "admin" as const });
  }
  if (target.status !== "PUBLISHED") {
    return ok({ ...base, allowed: false, reason: "not_published" as const });
  }
  if (target.access === "FREE") {
    return ok({ ...base, allowed: true, reason: "public" as const });
  }
  if (!auth) {
    return ok({
      ...base,
      allowed: false,
      reason:
        target.access === "PAID"
          ? ("purchase_required" as const)
          : ("subscription_required" as const),
    });
  }

  if (target.access === "SUBSCRIBERS") {
    const subscribed = await hasActiveSubscription(auth.userId);
    return ok({
      ...base,
      allowed: subscribed,
      reason: subscribed ? ("subscription" as const) : ("subscription_required" as const),
    });
  }

  const entitled = await hasEntitlement(auth.userId, targetType, target.id);
  return ok({
    ...base,
    allowed: entitled,
    reason: entitled ? ("entitlement" as const) : ("purchase_required" as const),
  });
});
