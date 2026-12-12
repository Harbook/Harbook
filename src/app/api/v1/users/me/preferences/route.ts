import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { parseBody } from "@/server/core/validation";
import { getMyPreferences, updateMyPreferences } from "@/server/users/preferences.service";
import { updatePreferencesSchema } from "@/server/users/user.schema";

export const GET = withApi(
  async (_req: NextRequest, { auth }) => ok(await getMyPreferences(auth!.userId)),
  { auth: true },
);

export const PATCH = withApi(
  async (req: NextRequest, { auth }) => {
    const input = await parseBody(req, updatePreferencesSchema);
    return ok(await updateMyPreferences(auth!.userId, input));
  },
  { auth: true, rateLimit: { limit: 30, windowSeconds: 60, name: "users:preferences" } },
);
