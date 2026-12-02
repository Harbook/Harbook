import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { idParamSchema, parseParams } from "@/server/core/validation";
import { prisma } from "@/server/database/prisma";
import { notFound, forbidden } from "@/server/core/errors";

type Params = { id: string };

export const GET = withApi<Params>(
  async (_req: NextRequest, { auth, params }) => {
    const { id } = parseParams(params, idParamSchema);
    
    const sub = await prisma.subscription.findUnique({
      where: { id },
      include: {
        plan: { select: { name: true, key: true } },
        user: { select: { id: true, email: true } },
      },
    });

    if (!sub) throw notFound("Subscription not found");
    
    // Allow the owner or an admin to view it
    if (sub.userId !== auth!.userId && !auth!.permissions.includes("admin:finance")) {
      throw forbidden("You do not have permission to view this subscription");
    }

    return ok({ subscription: sub });
  },
  { auth: true }
);

export const DELETE = withApi<Params>(
  async (_req: NextRequest, { auth, params }) => {
    const { id } = parseParams(params, idParamSchema);
    
    const sub = await prisma.subscription.findUnique({
      where: { id },
    });

    if (!sub) throw notFound("Subscription not found");
    
    // Only the owner can cancel their own subscription via this endpoint
    if (sub.userId !== auth!.userId) {
      throw forbidden("You can only cancel your own subscriptions");
    }

    await prisma.subscription.update({
      where: { id },
      data: {
        cancelAtPeriodEnd: true,
        canceledAt: new Date(),
      },
    });

    return ok({ 
      canceled: true, 
      message: "Subscription will cancel at the end of the current billing period." 
    });
  },
  { 
    auth: true, 
    rateLimit: { limit: 10, windowSeconds: 60, name: "subscriptions:cancel" } 
  }
);