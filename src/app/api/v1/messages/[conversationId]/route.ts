import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { created, ok } from "@/server/core/response";
import {
  paginationQuerySchema,
  parseBody,
  parseParams,
  parseQuery,
  z,
} from "@/server/core/validation";
import { getConversation, setMuted } from "@/server/messaging/conversation.service";
import { deleteMessage, listMessages, sendMessage } from "@/server/messaging/message.service";

type Params = { conversationId: string };

const paramsSchema = z.object({ conversationId: z.string().min(1).max(64) });
const sendSchema = z.object({
  body: z.string().trim().min(1).max(4000),
  replyToId: z.string().min(1).max(64).nullish(),
  attachments: z.array(z.unknown()).max(10).optional(),
});
const muteSchema = z.object({ muted: z.boolean() });
const deleteSchema = z.object({ messageId: z.string().min(1).max(64) });

export const GET = withApi<Params>(
  async (req: NextRequest, { auth, params }) => {
    const { conversationId } = parseParams(params, paramsSchema);
    const query = parseQuery(req, paginationQuerySchema);
    const [conversation, messages] = await Promise.all([
      getConversation(conversationId, auth!.userId),
      listMessages(conversationId, auth!.userId, query),
    ]);
    return ok({ conversation, messages: messages.items, meta: messages.meta });
  },
  { auth: true, permissions: ["messaging:use"] },
);

export const POST = withApi<Params>(
  async (req: NextRequest, { auth, params }) => {
    const { conversationId } = parseParams(params, paramsSchema);
    const { body, replyToId, attachments } = await parseBody(req, sendSchema);
    const message = await sendMessage(
      conversationId,
      auth!.userId,
      body,
      attachments,
      replyToId ?? null,
    );
    return created({ message });
  },
  {
    auth: true,
    permissions: ["messaging:use"],
    requireVerifiedEmail: true,
    rateLimit: { limit: 60, windowSeconds: 60, name: "messages:send" },
  },
);

export const PATCH = withApi<Params>(
  async (req: NextRequest, { auth, params }) => {
    const { conversationId } = parseParams(params, paramsSchema);
    const { muted } = await parseBody(req, muteSchema);
    return ok(await setMuted(conversationId, auth!.userId, muted));
  },
  { auth: true, permissions: ["messaging:use"] },
);

export const DELETE = withApi<Params>(
  async (req: NextRequest, { auth, params }) => {
    parseParams(params, paramsSchema);
    const { messageId } = await parseBody(req, deleteSchema);
    await deleteMessage(messageId, { userId: auth!.userId, permissions: auth!.permissions });
    return ok({ deleted: true });
  },
  { auth: true, permissions: ["messaging:use"] },
);
