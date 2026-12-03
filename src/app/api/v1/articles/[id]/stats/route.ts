import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { idParamSchema, parseParams } from "@/server/core/validation";
import { getArticleStats } from "@/server/content/stats.service";

type Params = { id: string };

export const GET = withApi<Params>(
  async (_req: NextRequest, { auth, params }) => {
    const { id } = parseParams(params, idParamSchema);
    const stats = await getArticleStats(id, {
      userId: auth!.userId,
      permissions: auth!.permissions,
    });
    return ok({ stats });
  },
  { auth: true },
);
