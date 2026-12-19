import { prisma } from "@/server/database/prisma";
import { badRequest, notFound, paymentRequired } from "@/server/core/errors";
import { hasEntitlement } from "@/server/content/entitlement.service";
import { contentRepository } from "@/server/content/content.repository";
import { createLogger } from "@/server/core/logger";
import { FormattingFormat } from "@prisma/client";

const logger = createLogger("library:download");

export type DownloadFormat = "PDF" | "EPUB" | "DOCX";

export interface DownloadRequest {
  targetType: "ARTICLE" | "BOOK";
  targetId: string;
  format: DownloadFormat;
  locale?: string;
}

export interface DownloadResult {
  downloadUrl: string;
  filename: string;
  format: DownloadFormat;
  expiresAt: string;
  jobId: string;
}

/**
 * Verifies the viewer actually owns the content before kicking off an export.
 * Authors always have access to their own work; everyone else needs a valid
 * entitlement or an active subscription that covers the content.
 */
async function assertDownloadAccess(
  viewerId: string,
  targetType: "ARTICLE" | "BOOK",
  targetId: string,
): Promise<{ title: string; slug: string; authorId: string }> {
  const target =
    targetType === "ARTICLE"
      ? await contentRepository.findArticleById(targetId)
      : await contentRepository.findBookById(targetId);

  if (!target) throw notFound("Content not found");
  if (target.status !== "PUBLISHED") {
    throw badRequest("Content is not published", { field: "targetId" });
  }

  // Authors can always download their own work.
  if (target.authorId === viewerId) {
    return { title: target.title, slug: target.slug, authorId: target.authorId };
  }

  // Free content is downloadable by anyone.
  if (target.access === "FREE") {
    return { title: target.title, slug: target.slug, authorId: target.authorId };
  }

  // Paid/subscriber content requires a live entitlement.
  const entitled = await hasEntitlement(viewerId, targetType, targetId);
  if (!entitled) {
    throw paymentRequired("You do not own this content");
  }

  return { title: target.title, slug: target.slug, authorId: target.authorId };
}

/**
 * Queues a formatting job for the requested content and returns a signed
 * download URL. The actual PDF/EPUB/DOCX generation happens asynchronously
 * through the formatting queue; the client polls GET /exports/:jobId until
 * the file is ready.
 *
 * CHANGE (library-download): one job per (viewer, target, format) tuple so a
 * reader cannot spam the queue with duplicate requests.
 */
export async function requestDownload(
  viewerId: string,
  input: DownloadRequest,
): Promise<DownloadResult> {
  const { title, slug, authorId } = await assertDownloadAccess(
    viewerId,
    input.targetType,
    input.targetId,
  );

  // Reuse an existing in-flight or completed job for the same tuple.
  const existing = await prisma.formattingJob.findFirst({
    where: {
      userId: viewerId,
      sourceType: input.targetType,
      sourceId: input.targetId,
      format: input.format as FormattingFormat,
      status: { in: ["QUEUED", "PROCESSING", "COMPLETED"] },
    },
    orderBy: { createdAt: "desc" },
  });

  if (existing?.status === "COMPLETED" && existing.fileUrl) {
    return {
      downloadUrl: existing.fileUrl,
      filename: buildFilename(slug, input.format),
      format: input.format,
      expiresAt: new Date(Date.now() + 24 * 3600_000).toISOString(),
      jobId: existing.id,
    };
  }

  if (existing && existing.status !== "COMPLETED") {
    return {
      downloadUrl: "",
      filename: buildFilename(slug, input.format),
      format: input.format,
      expiresAt: new Date(Date.now() + 24 * 3600_000).toISOString(),
      jobId: existing.id,
    };
  }

  // Create a new formatting job.
  const job = await prisma.formattingJob.create({
    data: {
      userId: viewerId,
      sourceType: input.targetType,
      sourceId: input.targetId,
      format: input.format as FormattingFormat,
      status: "QUEUED",
      options: {
        locale: input.locale ?? "en",
        title,
        slug,
        authorId,
      } as never,
    },
  });

  logger.info(
    { jobId: job.id, targetType: input.targetType, targetId: input.targetId, format: input.format },
    "Download job queued",
  );

  return {
    downloadUrl: "",
    filename: buildFilename(slug, input.format),
    format: input.format,
    expiresAt: new Date(Date.now() + 24 * 3600_000).toISOString(),
    jobId: job.id,
  };
}

function buildFilename(slug: string, format: DownloadFormat): string {
  const ext = format.toLowerCase();
  return `${slug || "download"}.${ext}`;
}

/**
 * Returns the list of formats available for a given content type.
 * Articles support all three; books support all three; chapters inherit from book.
 */
export function availableFormats(_targetType: "ARTICLE" | "BOOK"): DownloadFormat[] {
  return ["PDF", "EPUB", "DOCX"];
}
