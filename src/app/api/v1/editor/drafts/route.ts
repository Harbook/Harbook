import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { created, paginated } from "@/server/core/response";
import { parseBody, parseQuery } from "@/server/core/validation";
import { createDraftSchema, listDraftsQuerySchema } from "@/server/editor/editor.schema";
import { createDraft, listDrafts } from "@/server/editor/editor.service";
import type { CreateDraftInput } from "@/server/editor/editor.schema";

export const GET = withApi(
  async (req: NextRequest, { auth }) => {
    const query = parseQuery(req, listDraftsQuerySchema);
    const safeQuery = {
      ...query,
      order: (query.order ?? "desc") as "asc" | "desc",
      sort: (query.sort ?? "updated") as "title" | "created" | "updated",
      pageSize: query.pageSize ?? 20,
      page: query.page ?? 1,
    };
    const result = await listDrafts(auth!.userId, safeQuery);
    return paginated(result.items, result.meta);
  },
  { auth: true, permissions: ["content:create"] },
);

export const POST = withApi(
  async (req: NextRequest, { auth }) => {
    const input = await parseBody(req, createDraftSchema);

    // Normalise the parsed body into the stricter CreateDraftInput shape.
    // `title` is required by the service, so we fall back to "Untitled" when
    // the client omits it (same default as the Draft model).
    const safeInput: CreateDraftInput = {
      ...input,
      type: input.type ?? "ARTICLE",
      title: input.title?.trim() || "Untitled",
    };

    const draft = await createDraft(auth!.userId, safeInput);
    return created({ draft });
  },
  {
    auth: true,
    permissions: ["content:create"],
    rateLimit: { limit: 30, windowSeconds: 60, name: "editor:drafts:create" },
  },
);
