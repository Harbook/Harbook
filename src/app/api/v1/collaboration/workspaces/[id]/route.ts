import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { idParamSchema, parseBody, parseParams } from "@/server/core/validation";
import { updateSettingsSchema } from "@/server/collaboration/collaboration.schemas";
import {
  getWorkspaceOverview,
  updateWorkspaceSettings,
} from "@/server/collaboration/workspace.service";

type Params = { id: string };

export const GET = withApi<Params>(
  async (_req: NextRequest, { auth, params }) => {
    const { id } = parseParams(params, idParamSchema);
    return ok(await getWorkspaceOverview(id, auth!.userId));
  },
  { auth: true },
);

export const PATCH = withApi<Params>(
  async (req: NextRequest, { auth, params }) => {
    const { id } = parseParams(params, idParamSchema);
    const input = await parseBody(req, updateSettingsSchema);
    return ok({ settings: await updateWorkspaceSettings(id, auth!.userId, input.settings) });
  },
  { auth: true, rateLimit: { limit: 30, windowSeconds: 60, name: "collab:settings" } },
);
