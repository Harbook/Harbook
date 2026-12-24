import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { paginationQuerySchema, parseQuery, z } from "@/server/core/validation";
import {
  getUnreadCount,
  listNotifications,
  markAllRead,
  type NotificationType,
} from "@/server/notifications/notification.service";

const querySchema = paginationQuerySchema.extend({
  unreadOnly: z.coerce.boolean().optional(),
  type: z
    .enum([
      "follow",
      "like",
      "comment",
      "story_reply",
      "story_reaction",
      "message",
      "sale",
      "payout_approved",
      "payout_rejected",
      "new_chapter",
      "collaboration",
      "contribution_request",
      "contribution_approved",
      "contribution_rejected",
      "system",
    ] as [NotificationType, ...NotificationType[]])
    .optional(),
  unreadCount: z.coerce.boolean().optional(),
});

export const GET = withApi(
  async (req: NextRequest, { auth }) => {
    const query = parseQuery(req, querySchema);

    if (query.unreadCount) {
      return ok({ unreadCount: await getUnreadCount(auth!.userId) });
    }

    const result = await listNotifications(auth!.userId, query);
    return ok({ notifications: result.items, meta: result.meta });
  },
  { auth: true },
);

export const POST = withApi(
  async (_req: NextRequest, { auth }) => {
    const count = await markAllRead(auth!.userId);
    return ok({ markedRead: count });
  },
  { auth: true, rateLimit: { limit: 10, windowSeconds: 60, name: "notifications:mark-all" } },
);
