import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { idParamSchema, parseBody, parseParams, z } from "@/server/core/validation";
import { branchContentSchema } from "@/server/collaboration/collaboration-merge.schemas";
import { saveBranchContent } from "@/server/collaboration/branch.service";

type Params = { id: string; branchId: string };
const paramsSchema = idParamSchema.extend({ branchId: z.string().min(1).max(64) });

export const PATCH = withApi<Params>(
  async (req: NextRequest, { auth, params }) => {
    const { id, branchId } = parseParams(params, paramsSchema);
    const input = await parseBody(req, branchContentSchema, { maxBytes: 4_000_000 });
    return ok(await saveBranchContent(id, auth!.userId, branchId, input));
  },
  { auth: true, rateLimit: { limit: 240, windowSeconds: 60, name: "collab:branch-content" } },
);
