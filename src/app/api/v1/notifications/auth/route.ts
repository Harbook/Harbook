import { NextRequest, NextResponse } from "next/server";
import { withApi } from "@/server/core/middleware";
import { parseBody, z } from "@/server/core/validation";
import { pusherServer } from "@/server/calls/pusher.server";
import { forbidden } from "@/server/core/errors";

const bodySchema = z.object({
  socket_id: z.string().min(1),
  channel_name: z.string().min(1),
});

/**
 * POST /api/v1/notifications/auth
 *
 * Authorizes a user to subscribe to their own private notification channel.
 * Channel name MUST be `private-user-{userId}` and match the authenticated
 * user — otherwise anyone could spy on another user's inbox.
 */
export const POST = withApi(
  async (req: NextRequest, { auth }) => {
    const { socket_id, channel_name } = await parseBody(req, bodySchema);

    const match = channel_name.match(/^private-user-(.+)$/);
    if (!match || match[1] !== auth!.userId) {
      throw forbidden("Invalid channel");
    }

    const authResponse = pusherServer.authorizeChannel(socket_id, channel_name);
    // Pusher expects the raw { auth, channel_data? } object — not the
    // { success, data } envelope used everywhere else.
    return NextResponse.json(authResponse);
  },
  { auth: true, rateLimit: { limit: 60, windowSeconds: 60, name: "notifications:auth" } },
);
