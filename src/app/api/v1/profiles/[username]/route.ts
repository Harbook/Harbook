import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { parseParams, z } from "@/server/core/validation";
import { getPublicProfile } from "@/server/users/profile.service";

type Params = { username: string };
const paramsSchema = z.object({ username: z.string().min(1).max(30) });

export const GET = withApi<Params>(
  async (req: NextRequest, { auth, params }) => {
    const { username } = parseParams(params, paramsSchema);
    const profile = await getPublicProfile(username, auth?.userId);
    return ok({ profile });
  },
  { auth: false },
);
