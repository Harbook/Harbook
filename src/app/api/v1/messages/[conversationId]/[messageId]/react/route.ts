import { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { parseBody, parseParams, z } from "@/server/core/validation";
import { reactToMessage, unreactToMessage } from "@/server/messaging/message.service";

type Params = { conversationId: string; messageId: string };
const paramsSchema = z.object({
  conversationId: z.string().min(1).max(64),
  messageId: z.string().min(1).max(64),
});
const bodySchema = z.object({ emoji: z.string().min(1).max(8) });

export const POST = withApi<Params>(
  async (req: NextRequest, { auth, params }) => {
    const { messageId } = parseParams(params, paramsSchema);
    const { emoji } = await parseBody(req, bodySchema);
    await reactToMessage(messageId, auth!.userId, emoji);
    return ok({ reacted: true });
  },
  {
    auth: true,
    permissions: ["messaging:use"],
    rateLimit: { limit: 120, windowSeconds: 60, name: "messages:react" },
  },
);

export const DELETE = withApi<Params>(
  async (_req: NextRequest, { auth, params }) => {
    const { messageId } = parseParams(params, paramsSchema);
    await unreactToMessage(messageId, auth!.userId);
    return ok({ removed: true });
  },
  {
    auth: true,
    permissions: ["messaging:use"],
    rateLimit: { limit: 120, windowSeconds: 60, name: "messages:unreact" },
  },
);
