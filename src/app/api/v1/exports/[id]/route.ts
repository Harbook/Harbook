import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { ok } from "@/server/core/response";
import { idParamSchema, parseParams } from "@/server/core/validation";
import { notFound, forbidden } from "@/server/core/errors";
import { prisma } from "@/server/database/prisma";

type Params = { id: string };

/**
 * GET /api/v1/exports/[id]
 * Checks the status of a formatting/export job.
 * Used by the LibraryCard to poll until the file is ready for download.
 */
export const GET = withApi<Params>(
  async (_req: NextRequest, { auth, params }) => {
    const { id } = parseParams(params, idParamSchema);

    const job = await prisma.formattingJob.findUnique({
      where: { id },
      select: {
        id: true,
        status: true,
        fileUrl: true,
        userId: true,
      },
    });

    if (!job) {
      throw notFound("Export job not found");
    }

    // Security: Ensure the user owns this job
    if (job.userId !== auth!.userId) {
      throw forbidden("You do not have access to this export job");
    }

    return ok({
      id: job.id,
      status: job.status,
      fileUrl: job.fileUrl,
    });
  },
  { auth: true },
);
