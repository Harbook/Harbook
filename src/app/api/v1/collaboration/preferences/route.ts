import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { parseBody } from "@/server/core/validation";
import { updateCollaborationPreferenceSchema } from "@/server/collaboration/collaboration-discovery.schemas";
import {
  getCollaborationPreferences,
  updateCollaborationPreferences,
} from "@/server/collaboration/collaboration-discovery.service";

export const GET = withApi(
  async (_req: NextRequest, { auth }) => {
    return ok({ preferences: await getCollaborationPreferences(auth!.userId) });
  },
  { auth: true },
);

export const PATCH = withApi(
  async (req: NextRequest, { auth }) => {
    const input = await parseBody(req, updateCollaborationPreferenceSchema);
    return ok({ preferences: await updateCollaborationPreferences(auth!.userId, input) });
  },
  { auth: true, rateLimit: { limit: 30, windowSeconds: 60, name: "collab:preferences" } },
);
