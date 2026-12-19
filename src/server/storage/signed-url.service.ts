import { GetObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { env } from "@/config/env";
import { badRequest, serviceUnavailable } from "@/server/core/errors";
import { s3Provider } from "@/server/storage/s3.provider";

/**
 * Signed URLs for private objects (manuscripts, exports, purchased files).
 * Cloudinary assets are public CDN URLs and never need signing.
 */

const MAX_GET_TTL = 60 * 60 * 24; // 24h
const MAX_PUT_TTL = 60 * 15; // 15m

export async function signedDownloadUrl(
  key: string,
  options: { expiresInSeconds?: number; filename?: string } = {},
): Promise<{ url: string; expiresAt: string }> {
  if (!s3Provider.isConfigured()) throw serviceUnavailable("Object storage is not configured.");

  const ttl = Math.min(Math.max(options.expiresInSeconds ?? 900, 30), MAX_GET_TTL);
  const command = new GetObjectCommand({
    Bucket: s3Provider.bucket(),
    Key: key,
    ...(options.filename
      ? {
          ResponseContentDisposition: `attachment; filename="${options.filename.replace(/"/g, "")}"`,
        }
      : {}),
  });

  const url = await getSignedUrl(s3Provider.client(), command, { expiresIn: ttl });
  return { url, expiresAt: new Date(Date.now() + ttl * 1000).toISOString() };
}

export async function signedUploadUrl(input: {
  key: string;
  mimeType: string;
  expiresInSeconds?: number;
}): Promise<{ url: string; key: string; expiresAt: string }> {
  if (!s3Provider.isConfigured()) throw serviceUnavailable("Object storage is not configured.");
  if (!input.key || input.key.includes(".."))
    throw badRequest("Invalid object key.", { field: "key" });

  const ttl = Math.min(Math.max(input.expiresInSeconds ?? 600, 60), MAX_PUT_TTL);
  const command = new PutObjectCommand({
    Bucket: s3Provider.bucket(),
    Key: input.key,
    ContentType: input.mimeType,
  });

  const url = await getSignedUrl(s3Provider.client(), command, { expiresIn: ttl });
  return { url, key: input.key, expiresAt: new Date(Date.now() + ttl * 1000).toISOString() };
}

/** Public URL when a CDN host is configured, otherwise a short-lived signed URL. */
export async function displayUrl(key: string, ttl = 3600): Promise<string> {
  if (env.S3_PUBLIC_HOST) return `https://${env.S3_PUBLIC_HOST}/${key}`;
  const { url } = await signedDownloadUrl(key, { expiresInSeconds: ttl });
  return url;
}
