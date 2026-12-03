import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { idParamSchema, parseParams } from "@/server/core/validation";
import { markRead } from "@/server/notifications/notification.service";

type Params = { id: string };

export const PATCH = withApi<Params>(
  async (_req: NextRequest, { auth, params }) => {
    const { id } = parseParams(params, idParamSchema);
    await markRead(auth!.userId, id);
    return ok({ markedRead: true });
  },
  { auth: true, rateLimit: { limit: 60, windowSeconds: 60, name: "notifications:mark-read" } },
);
