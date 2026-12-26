import { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { parseBody, parseParams, z } from "@/server/core/validation";
import { updateMessage } from "@/server/messaging/message.service";

type Params = { conversationId: string; messageId: string };
const paramsSchema = z.object({
  conversationId: z.string().min(1).max(64),
  messageId: z.string().min(1).max(64),
});
const bodySchema = z.object({ body: z.string().trim().min(1).max(4000) });

export const PATCH = withApi<Params>(
  async (req: NextRequest, { auth, params }) => {
    const { messageId } = parseParams(params, paramsSchema);
    const { body } = await parseBody(req, bodySchema);
    const message = await updateMessage(messageId, auth!.userId, body);
    return ok({ message });
  },
  {
    auth: true,
    permissions: ["messaging:use"],
    rateLimit: { limit: 60, windowSeconds: 60, name: "messages:edit" },
  },
);
