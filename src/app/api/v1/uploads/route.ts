import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { ok, paginated } from "@/server/core/response";
import { paginationQuerySchema, parseBody, parseQuery, z } from "@/server/core/validation";
import { deleteAsset, getAsset, listAssets } from "@/server/storage/storage.service";

const listSchema = paginationQuerySchema.extend({
  kind: z.enum(["IMAGE", "COVER", "AVATAR", "FILE", "DOCUMENT", "EXPORT"]).optional(),
  id: z.string().min(1).max(64).optional(),
});

export const GET = withApi(
  async (req: NextRequest, { auth }) => {
    const query = parseQuery(req, listSchema);
    if (query.id) return ok({ asset: await getAsset(auth!.userId, query.id) });
    const result = await listAssets(auth!.userId, query);
    return paginated(result.items, result.meta);
  },
  { auth: true },
);

export const DELETE = withApi(
  async (req: NextRequest, { auth }) => {
    const { id } = await parseBody(req, z.object({ id: z.string().min(1).max(64) }));
    await deleteAsset(auth!.userId, id);
    return ok({ deleted: true });
  },
  { auth: true, rateLimit: { limit: 30, windowSeconds: 60, name: "uploads:delete" } },
);
