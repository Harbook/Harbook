import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { parseBody, z } from "@/server/core/validation";
import { publishContentSchema, publishDraftSchema } from "@/server/content/content.schema";
import {
  publishArticle,
  publishBook,
  publishChapter,
  publishDraft,
} from "@/server/content/publication.service";

const schema = z.union([publishDraftSchema, publishContentSchema]);

export const POST = withApi(
  async (req: NextRequest, { auth }) => {
    const input = await parseBody(req, schema);
    const viewer = { userId: auth!.userId, permissions: auth!.permissions };

    if ("draftId" in input) {
      const safeInput = {
        ...input,
        access: input.access ?? "FREE",
        priceCents: input.priceCents ?? 0,
      };
      return ok(await publishDraft(safeInput, viewer));
    }

    if (input.targetType === "ARTICLE") {
      return ok({ targetType: "ARTICLE", content: await publishArticle(input.targetId, viewer) });
    }
    if (input.targetType === "BOOK") {
      return ok({ targetType: "BOOK", content: await publishBook(input.targetId, viewer) });
    }
    return ok({ targetType: "CHAPTER", content: await publishChapter(input.targetId, viewer) });
  },
  {
    auth: true,
    permissions: ["content:publish"],
    requireVerifiedEmail: true,
    rateLimit: { limit: 30, windowSeconds: 60, name: "publishing:publish" },
  },
);
