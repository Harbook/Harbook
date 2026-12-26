import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { created, paginated } from "@/server/core/response";
import { paginationQuerySchema, parseBody, parseQuery, z } from "@/server/core/validation";
import { createAndRunJob, createJob, listJobs } from "@/server/formatting/formatting.service";

const listSchema = paginationQuerySchema.extend({
  status: z.enum(["QUEUED", "PROCESSING", "COMPLETED", "FAILED"]).optional(),
});

const createSchema = z.object({
  sourceType: z.enum(["DRAFT", "ARTICLE", "BOOK"]),
  sourceId: z.string().min(1).max(64),
  format: z.enum(["PDF", "EPUB", "DOCX"]),
  /** true → queue only (heavy books); false → render inline and return the file. */
  async: z.boolean().optional(),
  force: z.boolean().optional(),
  options: z
    .object({
      pageSize: z.enum(["A4", "A5", "LETTER", "LEGAL", "B5"]).optional(),
      marginMm: z.coerce.number().int().min(0).max(60).optional(),
      fontSizePt: z.coerce.number().min(7).max(18).optional(),
      lineHeight: z.coerce.number().min(1).max(2.4).optional(),
      fontFamily: z.enum(["serif", "sans", "mono"]).optional(),
      includeToc: z.boolean().optional(),
      chapterBreaks: z.boolean().optional(),
      hyphenate: z.boolean().optional(),
    })
    .optional(),
});

export const GET = withApi(
  async (req: NextRequest, { auth }) => {
    const query = parseQuery(req, listSchema);
    const result = await listJobs(auth!.userId, query);
    return paginated(result.items, result.meta);
  },
  { auth: true, permissions: ["export:use"] },
);

export const POST = withApi(
  async (req: NextRequest, { auth }) => {
    const input = await parseBody(req, createSchema);
    const payload = {
      sourceType: input.sourceType,
      sourceId: input.sourceId,
      format: input.format,
      options: input.options,
      force: input.force,
    };
    const job = input.async
      ? await createJob(auth!.userId, payload)
      : await createAndRunJob(auth!.userId, payload);
    return created({ job });
  },
  {
    auth: true,
    permissions: ["export:use"],
    requireVerifiedEmail: true,
    rateLimit: { limit: 20, windowSeconds: 60, name: "formatting:jobs:create" },
  },
);
