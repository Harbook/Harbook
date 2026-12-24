import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { idParamSchema, parseBody, parseParams, z } from "@/server/core/validation";
import { changeRoleSchema } from "@/server/collaboration/collaboration.schemas";
import { changeMemberRole, removeMember } from "@/server/collaboration/membership.service";

type Params = { id: string; memberId: string };
const paramsSchema = idParamSchema.extend({ memberId: z.string().min(1).max(64) });

export const PATCH = withApi<Params>(
  async (req: NextRequest, { auth, params }) => {
    const { id, memberId } = parseParams(params, paramsSchema);
    const input = await parseBody(req, changeRoleSchema);
    return ok({ member: await changeMemberRole(id, auth!.userId, memberId, input) });
  },
  { auth: true, rateLimit: { limit: 60, windowSeconds: 60, name: "collab:member-role" } },
);

export const DELETE = withApi<Params>(
  async (_req: NextRequest, { auth, params }) => {
    const { id, memberId } = parseParams(params, paramsSchema);
    return ok(await removeMember(id, auth!.userId, memberId));
  },
  { auth: true, rateLimit: { limit: 30, windowSeconds: 60, name: "collab:member-remove" } },
);
