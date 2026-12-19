import { customAlphabet } from "nanoid";
import type { AssetKind } from "@prisma/client";
import { prisma } from "@/server/database/prisma";
import { env } from "@/config/env";
import { forbidden, notFound, serviceUnavailable } from "@/server/core/errors";
import { getPagination, paginatedResult } from "@/server/core/pagination";
import { createLogger } from "@/server/core/logger";
import { cloudinaryProvider } from "@/server/storage/cloudinary.provider";
import { s3Provider } from "@/server/storage/s3.provider";
import { displayUrl } from "@/server/storage/signed-url.service";
import type { Paginated, PaginationQuery } from "@/types/api.types";

const logger = createLogger("storage:service");
const fileId = customAlphabet("abcdefghijklmnopqrstuvwxyz0123456789", 14);

export interface AssetView {
  id: string;
  kind: AssetKind;
  provider: string;
  key: string;
  url: string;
  mimeType: string;
  sizeBytes: number;
  width: number | null;
  height: number | null;
  createdAt: string;
}

function activeProvider() {
  if (env.STORAGE_PROVIDER === "s3") {
    if (!s3Provider.isConfigured())
      throw serviceUnavailable("S3 storage is selected but not configured.");
    return s3Provider;
  }
  if (!cloudinaryProvider.isConfigured()) {
    // Graceful fallback so a partially configured install can still upload.
    if (s3Provider.isConfigured()) return s3Provider;
    throw serviceUnavailable(
      "No storage provider is configured. Add Cloudinary or S3 credentials.",
    );
  }
  return cloudinaryProvider;
}

async function toView(row: {
  id: string;
  kind: AssetKind;
  provider: string;
  key: string;
  url: string;
  mimeType: string;
  sizeBytes: number;
  width: number | null;
  height: number | null;
  createdAt: Date;
}): Promise<AssetView> {
  const needsSigning =
    row.provider === "s3" && !env.S3_PUBLIC_HOST && !row.mimeType.startsWith("image/");
  return {
    id: row.id,
    kind: row.kind,
    provider: row.provider,
    key: row.key,
    url: needsSigning ? await displayUrl(row.key) : row.url,
    mimeType: row.mimeType,
    sizeBytes: row.sizeBytes,
    width: row.width,
    height: row.height,
    createdAt: row.createdAt.toISOString(),
  };
}

export interface StoreBinaryInput {
  userId: string;
  buffer: Buffer;
  kind: AssetKind;
  mimeType: string;
  extension: string;
  folder: string;
  width?: number | null;
  height?: number | null;
  checksum?: string | null;
}

export async function storeBinary(input: StoreBinaryInput): Promise<AssetView> {
  const provider = activeProvider();
  const filename = `${input.kind.toLowerCase()}-${fileId()}.${input.extension}`;

  const uploaded = await provider.upload(input.buffer, {
    folder: `${input.folder}/${input.userId}`,
    filename,
    mimeType: input.mimeType,
  });

  const row = await prisma.asset.create({
    data: {
      userId: input.userId,
      kind: input.kind,
      provider: provider.key,
      key: uploaded.key,
      url: uploaded.url,
      mimeType: input.mimeType,
      sizeBytes: uploaded.bytes,
      width: input.width ?? uploaded.width,
      height: input.height ?? uploaded.height,
      checksum: input.checksum ?? null,
    },
  });

  logger.info({ assetId: row.id, kind: input.kind, provider: provider.key }, "Asset stored");
  return toView(row);
}

export async function listAssets(
  userId: string,
  query: PaginationQuery & { kind?: AssetKind },
): Promise<Paginated<AssetView>> {
  const { page, pageSize, skip, take } = getPagination(query);
  const where = { userId, ...(query.kind ? { kind: query.kind } : {}) };

  const [rows, total] = await Promise.all([
    prisma.asset.findMany({ where, skip, take, orderBy: { createdAt: "desc" } }),
    prisma.asset.count({ where }),
  ]);

  const items = await Promise.all(rows.map(toView));
  return paginatedResult(items, total, page, pageSize);
}

export async function getAsset(userId: string, id: string): Promise<AssetView> {
  const row = await prisma.asset.findUnique({ where: { id } });
  if (!row) throw notFound("Asset not found");
  if (row.userId !== userId) throw forbidden();
  return toView(row);
}

export async function deleteAsset(userId: string, id: string): Promise<void> {
  const row = await prisma.asset.findUnique({ where: { id } });
  if (!row) throw notFound("Asset not found");
  if (row.userId !== userId) throw forbidden();

  if (row.provider === "cloudinary") {
    await cloudinaryProvider.destroy(row.key, row.mimeType.startsWith("image/") ? "image" : "raw");
  } else {
    await s3Provider.destroy(row.key);
  }

  await prisma.asset.delete({ where: { id } });
  logger.info({ assetId: id, userId }, "Asset deleted");
}
