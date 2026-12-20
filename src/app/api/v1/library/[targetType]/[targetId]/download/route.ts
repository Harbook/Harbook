import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { created, ok } from "@/server/core/response";
import { parseBody, parseParams, z } from "@/server/core/validation";
import {
  requestDownload,
  availableFormats,
  type DownloadFormat,
} from "@/server/library/library-download.service";

type Params = { targetType: string; targetId: string };

const paramsSchema = z.object({
  targetType: z.enum(["ARTICLE", "BOOK"]),
  targetId: z.string().min(1).max(64),
});

const bodySchema = z.object({
  format: z.enum(["PDF", "EPUB", "DOCX"]),
  locale: z.string().max(12).optional(),
});

/**
 * POST /api/v1/library/:targetType/:targetId/download
 * Queues a download job for the authenticated viewer.
 *
 * GET /api/v1/library/:targetType/:targetId/download
 * Returns the list of available formats + whether the viewer can download.
 */
export const GET = withApi<Params>(
  async (_req: NextRequest, { auth, params }) => {
    const { targetType, targetId } = parseParams(params, paramsSchema);
    // Auth check happens inside availableFormats + the download endpoint;
    // here we just return what is possible.
    return ok({
      targetType,
      targetId,
      formats: availableFormats(targetType as "ARTICLE" | "BOOK"),
      canDownload: Boolean(auth?.userId),
    });
  },
  { auth: true },
);

export const POST = withApi<Params>(
  async (req: NextRequest, { auth, params }) => {
    const { targetType, targetId } = parseParams(params, paramsSchema);
    const { format, locale } = await parseBody(req, bodySchema);

    const result = await requestDownload(auth!.userId, {
      targetType: targetType as "ARTICLE" | "BOOK",
      targetId,
      format: format as DownloadFormat,
      locale,
    });

    // If a job is already queued or processing, return 200 so the client polls.
    if (!result.downloadUrl) {
      return ok(result);
    }

    return created(result);
  },
  {
    auth: true,
    requireVerifiedEmail: true,
    rateLimit: { limit: 10, windowSeconds: 60, name: "library:download" },
  },
);
