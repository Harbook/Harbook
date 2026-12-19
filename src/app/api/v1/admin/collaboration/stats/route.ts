import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { getCollaborationAdminStats } from "@/server/collaboration/admin-collaboration.service";

export const GET = withApi(
  async (_req: NextRequest) => {
    return ok({ stats: await getCollaborationAdminStats() });
  },
  { auth: true, permissions: ["admin:access"] },
);
