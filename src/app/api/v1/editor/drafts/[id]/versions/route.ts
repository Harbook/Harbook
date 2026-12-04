import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { ok, paginated } from "@/server/core/response";
import { idParamSchema, parseBody, parseParams, parseQuery, z } from "@/server/core/validation";
import { listVersionsQuerySchema, restoreVersionSchema } from "@/server/editor/editor.schema";
import { getVersion, listVersions } from "@/server/editor/revision.service";
import { restoreDraftVersion } from "@/server/editor/editor.service";
import type { PaginationQuery } from "@/types/api.types";

type Params = { id: string };

const querySchema = listVersionsQuerySchema.extend({
  version: z.coerce.number().int().min(1).optional(),
});

export const GET = withApi<Params>(
  async (req: NextRequest, { auth, params }) => {
    const { id } = parseParams(params, idParamSchema);
    const query = parseQuery(req, querySchema);

    if (query.version !== undefined) {
      return ok({ version: await getVersion(id, query.version, auth!.userId) });
    }

    // Extract pagination fields explicitly so TypeScript knows they are required.
    const pagination: PaginationQuery = {
      page: query.page ?? 1,
      pageSize: query.pageSize ?? 20,
    };

    const result = await listVersions(id, auth!.userId, pagination);
    return paginated(result.items, result.meta);
  },
  { auth: true, permissions: ["content:create"] },
);

export const POST = withApi<Params>(
  async (req: NextRequest, { auth, params }) => {
    const { id } = parseParams(params, idParamSchema);
    const { version } = await parseBody(req, restoreVersionSchema);
    const draft = await restoreDraftVersion(id, version, auth!.userId);
    return ok({ draft });
  },
  {
    auth: true,
    permissions: ["content:edit"],
    rateLimit: { limit: 20, windowSeconds: 60, name: "editor:drafts:restore" },
  },
);
