import { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { parseBody, parseParams, z } from "@/server/core/validation";
import { acceptCall, endCall, getCall, rejectCall } from "@/server/calls/call.service";

type Params = { callId: string };
const paramsSchema = z.object({ callId: z.string().min(1).max(64) });
const actionSchema = z.object({ action: z.enum(["accept", "reject", "end"]) });

export const GET = withApi<Params>(
  async (_req: NextRequest, { auth, params }) => {
    const { callId } = parseParams(params, paramsSchema);
    const call = await getCall(callId);
    if (call.callerId !== auth!.userId && call.calleeId !== auth!.userId) {
      throw new Error("Not a participant");
    }
    return ok({ call });
  },
  { auth: true },
);

export const PATCH = withApi<Params>(
  async (req: NextRequest, { auth, params }) => {
    const { callId } = parseParams(params, paramsSchema);
    const { action } = await parseBody(req, actionSchema);

    let call;
    if (action === "accept") {
      call = await acceptCall(callId, auth!.userId);
    } else if (action === "reject") {
      call = await rejectCall(callId, auth!.userId);
    } else {
      call = await endCall(callId, auth!.userId);
    }
    return ok({ call });
  },
  { auth: true, permissions: ["messaging:use"] },
);
