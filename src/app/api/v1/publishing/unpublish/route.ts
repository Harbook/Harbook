import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { parseBody } from "@/server/core/validation";
import { publishContentSchema } from "@/server/content/content.schema";
import {
  unpublishArticle,
  unpublishBook,
  unpublishChapter,
} from "@/server/content/publication.service";

export const POST = withApi(
  async (req: NextRequest, { auth }) => {
    const input = await parseBody(req, publishContentSchema);
    const viewer = { userId: auth!.userId, permissions: auth!.permissions };

    if (input.targetType === "ARTICLE") {
      return ok({ targetType: "ARTICLE", content: await unpublishArticle(input.targetId, viewer) });
    }
    if (input.targetType === "BOOK") {
      return ok({ targetType: "BOOK", content: await unpublishBook(input.targetId, viewer) });
    }
    return ok({ targetType: "CHAPTER", content: await unpublishChapter(input.targetId, viewer) });
  },
  {
    auth: true,
    permissions: ["content:publish"],
    rateLimit: { limit: 30, windowSeconds: 60, name: "publishing:unpublish" },
  },
);
