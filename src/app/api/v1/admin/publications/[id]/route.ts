import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { idParamSchema, parseBody, parseParams, z } from "@/server/core/validation";
import { adminRepublish, adminUnpublish } from "@/server/admin/publications.service";

type Params = { id: string };

const unpublishSchema = z.object({
  type: z.enum(["ARTICLE", "BOOK"]),
  reason: z.string().trim().min(1).max(500),
});

const republishSchema = z.object({
  type: z.enum(["ARTICLE", "BOOK"]),
});

export const DELETE = withApi<Params>(
  async (req: NextRequest, { auth, params }) => {
    const { id } = parseParams(params, idParamSchema);
    const input = await parseBody(req, unpublishSchema);
    await adminUnpublish(input.type, id, auth!.userId, input.reason);
    return ok({ unpublished: true });
  },
  {
    auth: true,
    permissions: ["admin:content"],
    rateLimit: { limit: 30, windowSeconds: 60, name: "admin:publications:unpublish" },
  },
);

export const PUT = withApi<Params>(
  async (req: NextRequest, { auth, params }) => {
    const { id } = parseParams(params, idParamSchema);
    const input = await parseBody(req, republishSchema);
    await adminRepublish(input.type, id, auth!.userId);
    return ok({ republished: true });
  },
  {
    auth: true,
    permissions: ["admin:content"],
    rateLimit: { limit: 30, windowSeconds: 60, name: "admin:publications:republish" },
  },
);
