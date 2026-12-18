import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { created, ok } from "@/server/core/response";
import { idParamSchema, parseBody, parseParams } from "@/server/core/validation";
import { createCustomRoleSchema } from "@/server/collaboration/collaboration.schemas";
import { createCustomRole, listCustomRoles } from "@/server/collaboration/workspace.service";

type Params = { id: string };

export const GET = withApi<Params>(
  async (_req: NextRequest, { auth, params }) => {
    const { id } = parseParams(params, idParamSchema);
    const roles = await listCustomRoles(id, auth!.userId);
    return ok({
      roles: roles.map((r) => ({ id: r.id, name: r.name, permissions: r.permissions })),
    });
  },
  { auth: true },
);

export const POST = withApi<Params>(
  async (req: NextRequest, { auth, params }) => {
    const { id } = parseParams(params, idParamSchema);
    const input = await parseBody(req, createCustomRoleSchema);
    return created({ role: await createCustomRole(id, auth!.userId, input) });
  },
  { auth: true, rateLimit: { limit: 20, windowSeconds: 60, name: "collab:role-create" } },
);
