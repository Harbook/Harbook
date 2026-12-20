import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { idParamSchema, parseParams, z } from "@/server/core/validation";
import { deleteApplicationNote } from "@/server/collaboration/application-review.service";

type Params = { id: string; applicationId: string; noteId: string };
const paramsSchema = idParamSchema.extend({
  applicationId: z.string().min(1).max(64),
  noteId: z.string().min(1).max(64),
});

export const DELETE = withApi<Params>(
  async (_req: NextRequest, { auth, params }) => {
    const { id, applicationId, noteId } = parseParams(params, paramsSchema);
    return ok(await deleteApplicationNote(id, auth!.userId, applicationId, noteId));
  },
  { auth: true },
);
