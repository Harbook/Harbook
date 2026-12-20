import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { created, ok } from "@/server/core/response";
import { parseBody } from "@/server/core/validation";
import { createWorkspaceSchema } from "@/server/collaboration/collaboration.schemas";
import { createWorkspace, listMyWorkspaces } from "@/server/collaboration/workspace.service";

export const GET = withApi(
  async (_req: NextRequest, { auth }) => {
    return ok({ workspaces: await listMyWorkspaces(auth!.userId) });
  },
  { auth: true },
);

export const POST = withApi(
  async (req: NextRequest, { auth }) => {
    const input = await parseBody(req, createWorkspaceSchema);
    return created({ workspace: await createWorkspace(auth!.userId, input) });
  },
  {
    auth: true,
    requireVerifiedEmail: true,
    rateLimit: { limit: 10, windowSeconds: 60, name: "collab:workspace-create" },
  },
);
