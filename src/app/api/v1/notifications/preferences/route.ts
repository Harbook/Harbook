import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { parseBody, z } from "@/server/core/validation";
import {
  getNotificationPreferences,
  updateNotificationPreferences,
  type NotificationPreferences,
} from "@/server/notifications/notification.service";

const schema = z.object({
  channels: z
    .record(
      z.object({
        email: z.boolean().optional(),
        inApp: z.boolean().optional(),
      }),
    )
    .optional(),
  marketingEmails: z.boolean().optional(),
});

export const GET = withApi(
  async (_req: NextRequest, { auth }) =>
    ok({ preferences: await getNotificationPreferences(auth!.userId) }),
  { auth: true },
);

export const PATCH = withApi(
  async (req: NextRequest, { auth }) => {
    const input = await parseBody(req, schema);
    const prefs = await updateNotificationPreferences(
      auth!.userId,
      input as Partial<NotificationPreferences>,
    );
    return ok({ preferences: prefs });
  },
  { auth: true, rateLimit: { limit: 30, windowSeconds: 60, name: "notifications:preferences" } },
);
