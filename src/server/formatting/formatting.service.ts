import { createHash } from "node:crypto";
import type { FormattingFormat, TargetType } from "@prisma/client";
import { env } from "@/config/env";
import { badRequest, forbidden, notFound } from "@/server/core/errors";
import { createLogger } from "@/server/core/logger";
import { storeBinary } from "@/server/storage/storage.service";
import { signedDownloadUrl } from "@/server/storage/signed-url.service";
import { buildExportDocument, type RenderOptions } from "@/server/formatting/renderer.service";
import { renderPdf } from "@/server/formatting/pdf.service";
import { renderEpub } from "@/server/formatting/epub.service";
import { renderDocx } from "@/server/formatting/docx.service";
import {
  formattingRepository,
  mapFormattingJob,
  MAX_ATTEMPTS,
  type FormattingJobView,
} from "@/server/formatting/formatting.repository";

const logger = createLogger("formatting:service");

export interface ExportOptions extends RenderOptions {
  pageSize?: string;
  marginMm?: number;
}

export interface CreateJobInput {
  sourceType: "DRAFT" | "ARTICLE" | "BOOK";
  sourceId: string;
  format: FormattingFormat;
  options?: ExportOptions;
  /** Skip the reuse cache and force a fresh render. */
  force?: boolean;
}

const MIME_BY_FORMAT: Record<FormattingFormat, string> = {
  PDF: "application/pdf",
  EPUB: "application/epub+zip",
  DOCX: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
};

const EXT_BY_FORMAT: Record<FormattingFormat, string> = { PDF: "pdf", EPUB: "epub", DOCX: "docx" };

function normaliseOptions(options: ExportOptions = {}): ExportOptions {
  return {
    pageSize: (options.pageSize ?? env.PDF_PAGE_SIZE).toUpperCase(),
    marginMm: options.marginMm ?? env.PDF_MARGIN_MM,
    fontSizePt: options.fontSizePt ?? 11,
    lineHeight: options.lineHeight ?? 1.65,
    fontFamily: options.fontFamily ?? "serif",
    includeToc: options.includeToc !== false,
    chapterBreaks: options.chapterBreaks !== false,
    hyphenate: options.hyphenate !== false,
  };
}

function hashOptions(options: ExportOptions): string {
  return createHash("sha1").update(JSON.stringify(options)).digest("hex").slice(0, 16);
}

export async function createJob(userId: string, input: CreateJobInput): Promise<FormattingJobView> {
  // Ownership + existence are validated before anything is queued.
  await buildExportDocument(input.sourceType, input.sourceId, userId);

  const options = normaliseOptions(input.options);
  const optionsHash = hashOptions(options);

  if (!input.force) {
    const reusable = await formattingRepository.findReusable(
      userId,
      input.sourceType as TargetType,
      input.sourceId,
      input.format,
      optionsHash,
    );
    if (reusable?.fileUrl) {
      logger.info({ jobId: reusable.id }, "Reusing completed export");
      return mapFormattingJob(reusable);
    }
  }

  const job = await formattingRepository.create({
    userId,
    sourceType: input.sourceType as TargetType,
    sourceId: input.sourceId,
    format: input.format,
    options: { ...options, optionsHash },
  });

  logger.info(
    { jobId: job.id, format: input.format, sourceType: input.sourceType },
    "Export queued",
  );
  return mapFormattingJob(job);
}

export async function getJob(
  userId: string,
  id: string,
): Promise<FormattingJobView & { downloadUrl: string | null }> {
  const job = await formattingRepository.findById(id);
  if (!job) throw notFound("Export job not found");
  if (job.userId !== userId) throw forbidden();

  let downloadUrl: string | null = job.fileUrl;
  if (job.status === "COMPLETED" && job.fileUrl && job.fileUrl.includes(".s3.")) {
    try {
      const assetKey =
        job.options && typeof job.options === "object"
          ? (job.options as Record<string, unknown>).assetKey
          : null;
      if (typeof assetKey === "string") {
        const signed = await signedDownloadUrl(assetKey, { expiresInSeconds: 3600 });
        downloadUrl = signed.url;
      }
    } catch {
      downloadUrl = job.fileUrl;
    }
  }

  return { ...mapFormattingJob(job), downloadUrl };
}

export async function listJobs(
  userId: string,
  query: Parameters<typeof formattingRepository.list>[1],
) {
  return formattingRepository.list(userId, query);
}

export async function deleteJob(userId: string, id: string): Promise<void> {
  const job = await formattingRepository.findById(id);
  if (!job) throw notFound("Export job not found");
  if (job.userId !== userId) throw forbidden();
  await formattingRepository.remove(id);
}

/** Executes one job end to end. Called by the worker and by inline processing. */
export async function processJob(jobId: string): Promise<FormattingJobView> {
  const job = await formattingRepository.findById(jobId);
  if (!job) throw notFound("Export job not found");
  if (job.status === "COMPLETED") return mapFormattingJob(job);

  await formattingRepository.markProcessing(job.id);
  const started = Date.now();

  try {
    const options = (job.options ?? {}) as ExportOptions;
    const document = await buildExportDocument(
      job.sourceType as "DRAFT" | "ARTICLE" | "BOOK",
      job.sourceId,
      job.userId,
    );

    let buffer: Buffer;
    let engine = "builtin";

    if (job.format === "PDF") {
      const result = await renderPdf(document, options);
      buffer = result.buffer;
      engine = result.engine;
    } else if (job.format === "EPUB") {
      const result = await renderEpub(document, options);
      buffer = result.buffer;
      engine = "epub3";
    } else if (job.format === "DOCX") {
      const result = await renderDocx(document, options);
      buffer = result.buffer;
      engine = "docx";
    } else {
      throw badRequest(`Unsupported export format: ${job.format}`);
    }

    const asset = await storeBinary({
      userId: job.userId,
      buffer,
      kind: "EXPORT",
      mimeType: MIME_BY_FORMAT[job.format],
      extension: EXT_BY_FORMAT[job.format],
      folder: "exports",
    });

    const completed = await formattingRepository.markCompleted(job.id, {
      fileUrl: asset.url,
      fileSizeBytes: buffer.byteLength,
    });

    await formattingRepository.markCompleted(job.id, {
      fileUrl: asset.url,
      fileSizeBytes: buffer.byteLength,
    });

    logger.info(
      {
        jobId: job.id,
        format: job.format,
        engine,
        bytes: buffer.byteLength,
        ms: Date.now() - started,
      },
      "Export completed",
    );

    return mapFormattingJob(completed);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const attempts = job.attempts + 1;
    const requeue =
      attempts < MAX_ATTEMPTS && !message.toLowerCase().includes("only export your own");
    await formattingRepository.markFailed(job.id, message, requeue);
    logger.warn({ jobId: job.id, attempts, requeue, err: error }, "Export failed");
    throw error;
  }
}

/**
 * Runs a job immediately so the writer gets a file in one request on small
 * documents; the queue remains the path for heavy books and cron retries.
 */
export async function createAndRunJob(
  userId: string,
  input: CreateJobInput,
): Promise<FormattingJobView> {
  const job = await createJob(userId, input);
  if (job.status === "COMPLETED") return job;
  try {
    return await processJob(job.id);
  } catch {
    const refreshed = await formattingRepository.findById(job.id);
    return refreshed ? mapFormattingJob(refreshed) : job;
  }
}
