import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { created, paginated } from "@/server/core/response";
import { idParamSchema, parseBody, parseParams, parseQuery } from "@/server/core/validation";
import {
  createAssignmentSchema,
  listAssignmentsSchema,
} from "@/server/collaboration/collaboration-content.schemas";
import {
  createAssignment,
  listWorkspaceAssignments,
} from "@/server/collaboration/assignment.service";

type Params = { id: string };

export const GET = withApi<Params>(
  async (req: NextRequest, { auth, params }) => {
    const { id } = parseParams(params, idParamSchema);
    const query = parseQuery(req, listAssignmentsSchema);
    const result = await listWorkspaceAssignments(id, auth!.userId, query);
    return paginated(result.items, result.meta);
  },
  { auth: true },
);

export const POST = withApi<Params>(
  async (req: NextRequest, { auth, params }) => {
    const { id } = parseParams(params, idParamSchema);
    const input = await parseBody(req, createAssignmentSchema);
    return created({ assignment: await createAssignment(id, auth!.userId, input) });
  },
  {
    auth: true,
    requireVerifiedEmail: true,
    rateLimit: { limit: 60, windowSeconds: 60, name: "collab:assignment-create" },
  },
);
