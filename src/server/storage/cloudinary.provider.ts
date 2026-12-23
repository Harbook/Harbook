import { v2 as cloudinary } from "cloudinary";
import { env } from "@/config/env";
import { serviceUnavailable } from "@/server/core/errors";
import { createLogger } from "@/server/core/logger";

const logger = createLogger("storage:cloudinary");

/**
 * Cloudinary provider — the default home for images, avatars and covers.
 * Delivery URLs are public and CDN-backed, so no signing is needed for display.
 */

export interface ProviderUploadResult {
  key: string;
  url: string;
  bytes: number;
  width: number | null;
  height: number | null;
  mimeType: string;
}

let configured = false;

function client() {
  if (!env.CLOUDINARY_CLOUD_NAME || !env.CLOUDINARY_API_KEY || !env.CLOUDINARY_API_SECRET) {
    throw serviceUnavailable(
      "Cloudinary is not configured. Add the cloud name, API key and API secret.",
    );
  }
  if (!configured) {
    cloudinary.config({
      cloud_name: env.CLOUDINARY_CLOUD_NAME,
      api_key: env.CLOUDINARY_API_KEY,
      api_secret: env.CLOUDINARY_API_SECRET,
      secure: true,
    });
    configured = true;
  }
  return cloudinary;
}

export const cloudinaryProvider = {
  key: "cloudinary" as const,

  isConfigured(): boolean {
    return Boolean(
      env.CLOUDINARY_CLOUD_NAME && env.CLOUDINARY_API_KEY && env.CLOUDINARY_API_SECRET,
    );
  },

  async upload(
    buffer: Buffer,
    options: { folder: string; filename: string; mimeType: string; resourceType?: "image" | "raw" },
  ): Promise<ProviderUploadResult> {
    const api = client();
    const resourceType =
      options.resourceType ?? (options.mimeType.startsWith("image/") ? "image" : "raw");

    return new Promise<ProviderUploadResult>((resolve, reject) => {
      const stream = api.uploader.upload_stream(
        {
          folder: `harbook/${options.folder}`,
          public_id: options.filename,
          resource_type: resourceType,
          overwrite: false,
          unique_filename: false,
          invalidate: true,
        },
        (error, result) => {
          if (error || !result) {
            logger.warn({ err: error }, "Cloudinary upload failed");
            reject(serviceUnavailable("Image host rejected the upload."));
            return;
          }
          resolve({
            key: result.public_id,
            url: result.secure_url,
            bytes: result.bytes,
            width: result.width ?? null,
            height: result.height ?? null,
            mimeType: options.mimeType,
          });
        },
      );
      stream.end(buffer);
    });
  },

  async destroy(key: string, resourceType: "image" | "raw" = "image"): Promise<void> {
    const api = client();
    try {
      await api.uploader.destroy(key, { resource_type: resourceType, invalidate: true });
    } catch (error) {
      logger.warn({ err: error, key }, "Cloudinary destroy failed");
    }
  },

  /** CDN transform URL — used for cards and avatars without re-uploading. */
  transform(
    key: string,
    options: { width?: number; height?: number; crop?: "fill" | "fit" | "limit" },
  ): string {
    const api = client();
    return api.url(key, {
      secure: true,
      transformation: [
        {
          width: options.width,
          height: options.height,
          crop: options.crop ?? "fill",
          gravity: "auto",
          fetch_format: "auto",
          quality: "auto",
        },
      ],
    });
  },
};
