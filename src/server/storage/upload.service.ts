import { createHash } from "node:crypto";
import sharp from "sharp";
import { env } from "@/config/env";
import { DOCUMENT_MIME_TYPES, IMAGE_MIME_TYPES } from "@/config/constants";
import { badRequest, payloadTooLarge, unsupportedMediaType } from "@/server/core/errors";
import { createLogger } from "@/server/core/logger";

const logger = createLogger("storage:upload");

/**
 * Upload validation and image processing.
 * Every image is decoded by sharp before it reaches storage — this rejects
 * disguised payloads, strips EXIF/GPS, and normalises orientation.
 */

export const MAX_IMAGE_EDGE = 4096;
export const MASTER_IMAGE_EDGE = 2048;

export interface ValidatedFile {
  buffer: Buffer;
  mimeType: string;
  sizeBytes: number;
  width: number | null;
  height: number | null;
  checksum: string;
  extension: string;
}

const EXTENSION_BY_MIME: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
  "image/avif": "avif",
  "application/pdf": "pdf",
  "application/epub+zip": "epub",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
};

function assertSize(size: number, maxMb: number, field: string): void {
  if (size <= 0) throw badRequest("The file is empty.", { field });
  if (size > maxMb * 1024 * 1024) {
    throw payloadTooLarge(`Maximum size is ${maxMb} MB.`);
  }
}

export async function readImage(file: File): Promise<ValidatedFile> {
  const declared = file.type || "application/octet-stream";
  if (!IMAGE_MIME_TYPES.includes(declared as (typeof IMAGE_MIME_TYPES)[number])) {
    throw unsupportedMediaType(`Allowed image types: ${IMAGE_MIME_TYPES.join(", ")}.`);
  }
  assertSize(file.size, env.UPLOAD_MAX_IMAGE_MB, "file");

  const buffer = Buffer.from(await file.arrayBuffer());

  let metadata: sharp.Metadata;
  try {
    metadata = await sharp(buffer, { animated: false }).metadata();
  } catch (error) {
    logger.warn({ err: error }, "Rejected unreadable image");
    throw badRequest("This file is not a readable image.", { field: "file" });
  }

  if (!metadata.width || !metadata.height) {
    throw badRequest("Could not determine image dimensions.", { field: "file" });
  }
  if (metadata.width > MAX_IMAGE_EDGE || metadata.height > MAX_IMAGE_EDGE) {
    throw badRequest(`Images may not exceed ${MAX_IMAGE_EDGE}px on either edge.`, {
      field: "file",
    });
  }

  const format = metadata.format ?? "jpeg";
  const mimeType = format === "jpeg" ? "image/jpeg" : `image/${format}`;

  return {
    buffer,
    mimeType,
    sizeBytes: buffer.byteLength,
    width: metadata.width,
    height: metadata.height,
    checksum: createHash("sha256").update(buffer).digest("hex"),
    extension: EXTENSION_BY_MIME[mimeType] ?? "jpg",
  };
}

export async function readFile(file: File): Promise<ValidatedFile> {
  const declared = file.type || "application/octet-stream";
  if (!DOCUMENT_MIME_TYPES.includes(declared as (typeof DOCUMENT_MIME_TYPES)[number])) {
    throw unsupportedMediaType(`Allowed document types: ${DOCUMENT_MIME_TYPES.join(", ")}.`);
  }
  assertSize(file.size, env.UPLOAD_MAX_FILE_MB, "file");

  const buffer = Buffer.from(await file.arrayBuffer());

  // Magic-byte checks so a renamed executable cannot pass as a document.
  const head = buffer.subarray(0, 5).toString("latin1");
  if (declared === "application/pdf" && !head.startsWith("%PDF-")) {
    throw badRequest("This file is not a valid PDF.", { field: "file" });
  }
  if (declared !== "application/pdf" && buffer.subarray(0, 2).toString("latin1") !== "PK") {
    throw badRequest("This file is not a valid EPUB/DOCX archive.", { field: "file" });
  }

  return {
    buffer,
    mimeType: declared,
    sizeBytes: buffer.byteLength,
    width: null,
    height: null,
    checksum: createHash("sha256").update(buffer).digest("hex"),
    extension: EXTENSION_BY_MIME[declared] ?? "bin",
  };
}

/** Downscaled, metadata-free WebP master. */
export async function toMasterImage(
  buffer: Buffer,
  options: { maxEdge?: number; quality?: number } = {},
): Promise<{ buffer: Buffer; width: number; height: number; mimeType: string }> {
  const maxEdge = options.maxEdge ?? MASTER_IMAGE_EDGE;
  const pipeline = sharp(buffer, { animated: false })
    .rotate()
    .resize({ width: maxEdge, height: maxEdge, fit: "inside", withoutEnlargement: true })
    .webp({ quality: options.quality ?? 88, effort: 4 });

  const output = await pipeline.toBuffer({ resolveWithObject: true });
  return {
    buffer: output.data,
    width: output.info.width,
    height: output.info.height,
    mimeType: "image/webp",
  };
}

/** Fixed-ratio cover thumbnail (defaults to the platform's 400×600 book ratio). */
export async function toThumbnail(
  buffer: Buffer,
  width = env.COVER_THUMBNAIL_WIDTH,
  height = env.COVER_THUMBNAIL_HEIGHT,
): Promise<{ buffer: Buffer; width: number; height: number; mimeType: string }> {
  const output = await sharp(buffer, { animated: false })
    .rotate()
    .resize({ width, height, fit: "cover", position: "attention" })
    .webp({ quality: 84, effort: 4 })
    .toBuffer({ resolveWithObject: true });

  return {
    buffer: output.data,
    width: output.info.width,
    height: output.info.height,
    mimeType: "image/webp",
  };
}

/** Square avatar crop. */
export async function toAvatar(
  buffer: Buffer,
  size = 512,
): Promise<{ buffer: Buffer; width: number; height: number; mimeType: string }> {
  const output = await sharp(buffer, { animated: false })
    .rotate()
    .resize({ width: size, height: size, fit: "cover", position: "attention" })
    .webp({ quality: 86 })
    .toBuffer({ resolveWithObject: true });

  return {
    buffer: output.data,
    width: output.info.width,
    height: output.info.height,
    mimeType: "image/webp",
  };
}
