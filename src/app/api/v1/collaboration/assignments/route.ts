import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { paginated } from "@/server/core/response";
import { parseQuery } from "@/server/core/validation";
import { listAssignmentsSchema } from "@/server/collaboration/collaboration-content.schemas";
import { listMyAssignments } from "@/server/collaboration/assignment.service";

export const GET = withApi(
  async (req: NextRequest, { auth }) => {
    const query = parseQuery(req, listAssignmentsSchema);
    const result = await listMyAssignments(auth!.userId, query);
    return paginated(result.items, result.meta);
  },
  { auth: true },
);
