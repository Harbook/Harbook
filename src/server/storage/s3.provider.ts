import { DeleteObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { env } from "@/config/env";
import { serviceUnavailable } from "@/server/core/errors";
import { createLogger } from "@/server/core/logger";
import type { ProviderUploadResult } from "@/server/storage/cloudinary.provider";

const logger = createLogger("storage:s3");

/**
 * S3-compatible provider (AWS S3, Cloudflare R2, MinIO, Backblaze B2).
 * Objects are stored privately; display happens through signed URLs unless
 * S3_PUBLIC_HOST points at a public bucket/CDN domain.
 */

let cached: S3Client | null = null;

function client(): S3Client {
  if (!env.S3_BUCKET || !env.S3_ACCESS_KEY_ID || !env.S3_SECRET_ACCESS_KEY) {
    throw serviceUnavailable(
      "S3 storage is not configured. Add bucket, access key and secret key.",
    );
  }
  if (!cached) {
    cached = new S3Client({
      region: env.S3_REGION,
      ...(env.S3_ENDPOINT ? { endpoint: env.S3_ENDPOINT } : {}),
      forcePathStyle: env.S3_FORCE_PATH_STYLE,
      credentials: {
        accessKeyId: env.S3_ACCESS_KEY_ID,
        secretAccessKey: env.S3_SECRET_ACCESS_KEY,
      },
    });
  }
  return cached;
}

export const s3Provider = {
  key: "s3" as const,

  isConfigured(): boolean {
    return Boolean(env.S3_BUCKET && env.S3_ACCESS_KEY_ID && env.S3_SECRET_ACCESS_KEY);
  },

  async upload(
    buffer: Buffer,
    options: { folder: string; filename: string; mimeType: string },
  ): Promise<ProviderUploadResult> {
    const s3 = client();
    const key = `${options.folder}/${options.filename}`;

    try {
      await s3.send(
        new PutObjectCommand({
          Bucket: env.S3_BUCKET,
          Key: key,
          Body: buffer,
          ContentType: options.mimeType,
          CacheControl: "public, max-age=31536000, immutable",
        }),
      );
    } catch (error) {
      logger.warn({ err: error, key }, "S3 upload failed");
      throw serviceUnavailable("Object storage rejected the upload.");
    }

    const url = env.S3_PUBLIC_HOST
      ? `https://${env.S3_PUBLIC_HOST}/${key}`
      : `${(env.S3_ENDPOINT ?? `https://s3.${env.S3_REGION}.amazonaws.com`).replace(/\/$/, "")}/${env.S3_BUCKET}/${key}`;

    return {
      key,
      url,
      bytes: buffer.byteLength,
      width: null,
      height: null,
      mimeType: options.mimeType,
    };
  },

  async destroy(key: string): Promise<void> {
    try {
      await client().send(new DeleteObjectCommand({ Bucket: env.S3_BUCKET, Key: key }));
    } catch (error) {
      logger.warn({ err: error, key }, "S3 delete failed");
    }
  },

  bucket(): string {
    if (!env.S3_BUCKET) throw serviceUnavailable("S3 bucket is not configured.");
    return env.S3_BUCKET;
  },

  client,
};
