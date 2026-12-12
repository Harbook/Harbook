import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { parseQuery, z } from "@/server/core/validation";
import { getPublicationSuccessPayload } from "@/server/content/publication-stats.service";
import { notFound } from "@/server/core/errors";

const schema = z.object({
  type: z.enum(["ARTICLE", "BOOK"]),
  slug: z.string().trim().min(1).max(200),
});

export const GET = withApi(
  async (req: NextRequest, { auth }) => {
    const { type, slug } = parseQuery(req, schema);
    const payload = await getPublicationSuccessPayload(type, slug, auth!.userId);
    if (!payload) throw notFound("Publication not found");
    return ok({ publication: payload });
  },
  { auth: true },
);
