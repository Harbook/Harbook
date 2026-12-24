import { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { created, ok } from "@/server/core/response";
import { parseBody, parseQuery, z } from "@/server/core/validation";
import { initiateCall, listCallHistory } from "@/server/calls/call.service";

const bodySchema = z.object({
  conversationId: z.string().min(1).max(64),
  callType: z.enum(["VOICE", "VIDEO"]),
});

// CHANGE (call-timeline): history endpoint so the thread can render WhatsApp-
// style call entries (missed / duration / redial) inline with messages.
const historyQuerySchema = z.object({
  conversationId: z.string().min(1).max(64),
});

export const GET = withApi(
  async (req: NextRequest, { auth }) => {
    const { conversationId } = parseQuery(req, historyQuerySchema);
    const calls = await listCallHistory(conversationId, auth!.userId);
    return ok({ calls });
  },
  { auth: true, permissions: ["messaging:use"] },
);

export const POST = withApi(
  async (req: NextRequest, { auth }) => {
    const { conversationId, callType } = await parseBody(req, bodySchema);
    const call = await initiateCall(conversationId, auth!.userId, callType);
    return created({ call });
  },
  {
    auth: true,
    permissions: ["messaging:use"],
    requireVerifiedEmail: true,
    rateLimit: { limit: 10, windowSeconds: 60, name: "calls:initiate" },
  },
);
