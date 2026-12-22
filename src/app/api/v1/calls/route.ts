import { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { created } from "@/server/core/response";
import { parseBody, z } from "@/server/core/validation";
import { initiateCall } from "@/server/calls/call.service";

const bodySchema = z.object({
  conversationId: z.string().min(1).max(64),
  callType: z.enum(["VOICE", "VIDEO"]),
});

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
