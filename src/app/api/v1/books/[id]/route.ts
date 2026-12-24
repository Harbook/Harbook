import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { noContent, ok } from "@/server/core/response";
import { idParamSchema, parseBody, parseParams } from "@/server/core/validation";
import { updateBookSchema } from "@/server/content/content.schema";
import { archiveBook, updateBook } from "@/server/content/content.service";
import { getReadableBook } from "@/server/content/content-access.service";

type Params = { id: string };

/**
 * CHANGE (access-control): public read. The paywall is enforced inside
 * getReadableBook, not by requiring a session. Without an explicit
 * `auth: false` the route inherits withApi's default, and a guest either
 * gets 401 (no BuyButton at all) or relies on undocumented behaviour.
 */
export const GET = withApi<Params>(
  async (_req: NextRequest, { auth, params }) => {
    const { id } = parseParams(params, idParamSchema);
    const result = await getReadableBook(id, {
      userId: auth?.userId ?? null,
      permissions: auth?.permissions ?? [],
    });
    return ok(result);
  },
  { auth: false },
);

export const PATCH = withApi<Params>(
  async (req: NextRequest, { auth, params }) => {
    const { id } = parseParams(params, idParamSchema);
    const input = await parseBody(req, updateBookSchema);
    const book = await updateBook(id, input, {
      userId: auth!.userId,
      permissions: auth!.permissions,
    });
    return ok({ book });
  },
  {
    auth: true,
    permissions: ["content:edit"],
    rateLimit: { limit: 60, windowSeconds: 60, name: "books:update" },
  },
);

export const DELETE = withApi<Params>(
  async (_req: NextRequest, { auth, params }) => {
    const { id } = parseParams(params, idParamSchema);
    await archiveBook(id, { userId: auth!.userId, permissions: auth!.permissions });
    return noContent();
  },
  { auth: true, permissions: ["content:delete"] },
);
