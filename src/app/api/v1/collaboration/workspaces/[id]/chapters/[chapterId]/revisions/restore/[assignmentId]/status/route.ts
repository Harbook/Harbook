import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { idParamSchema, parseBody, parseParams, z } from "@/server/core/validation";
import { assignmentStatusSchema } from "@/server/collaboration/collaboration-content.schemas";
import { transitionAssignment } from "@/server/collaboration/assignment.service";

type Params = { id: string; assignmentId: string };
const paramsSchema = idParamSchema.extend({ assignmentId: z.string().min(1).max(64) });

export const POST = withApi<Params>(
  async (req: NextRequest, { auth, params }) => {
    const { id, assignmentId } = parseParams(params, paramsSchema);
    const input = await parseBody(req, assignmentStatusSchema);
    return ok({ assignment: await transitionAssignment(id, auth!.userId, assignmentId, input) });
  },
  { auth: true, rateLimit: { limit: 60, windowSeconds: 60, name: "collab:assignment-status" } },
);
