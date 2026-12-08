import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { created, paginated } from "@/server/core/response";
import { paginationQuerySchema, parseBody, parseQuery, z } from "@/server/core/validation";
import { listConversations, startConversation } from "@/server/messaging/conversation.service";

const startSchema = z
  .object({
    recipientId: z.string().min(1).max(64).optional(),
    username: z.string().trim().min(3).max(30).optional(),
  })
  .refine((data) => Boolean(data.recipientId || data.username), {
    message: "Provide recipientId or username",
  });

export const GET = withApi(
  async (req: NextRequest, { auth }) => {
    const query = parseQuery(req, paginationQuerySchema);
    const result = await listConversations(auth!.userId, query);
    return paginated(result.items, result.meta);
  },
  { auth: true, permissions: ["messaging:use"] },
);

export const POST = withApi(
  async (req: NextRequest, { auth }) => {
    const input = await parseBody(req, startSchema);
    const conversation = await startConversation(auth!.userId, input);
    return created({ conversation });
  },
  {
    auth: true,
    permissions: ["messaging:use"],
    requireVerifiedEmail: true,
    rateLimit: { limit: 20, windowSeconds: 60, name: "messages:start" },
  },
);
