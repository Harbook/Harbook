import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { idParamSchema, parseParams, z } from "@/server/core/validation";
import { detachAsset } from "@/server/collaboration/application.service";

type Params = { id: string; attachmentId: string };
const paramsSchema = idParamSchema.extend({ attachmentId: z.string().min(1).max(64) });

export const DELETE = withApi<Params>(
  async (_req: NextRequest, { auth, params }) => {
    const { id, attachmentId } = parseParams(params, paramsSchema);
    return ok(await detachAsset(auth!.userId, id, attachmentId));
  },
  { auth: true },
);
