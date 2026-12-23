import type { NextRequest } from "next/server";
import { withApi } from "@/server/core/middleware";
import { created } from "@/server/core/response";
import { badRequest } from "@/server/core/errors";
import { storeBinary } from "@/server/storage/storage.service";
import { readFile } from "@/server/storage/upload.service";
import { signedDownloadUrl } from "@/server/storage/signed-url.service";
import { env } from "@/config/env";

/**
 * multipart/form-data — manuscripts and documents (PDF / EPUB / DOCX).
 * Stored privately on S3 when that provider is active.
 */
export const POST = withApi(
  async (req: NextRequest, { auth }) => {
    const form = await req.formData();
    const file = form.get("file");
    if (!(file instanceof File))
      throw badRequest("Attach a document in the 'file' field.", { field: "file" });

    const validated = await readFile(file);

    const asset = await storeBinary({
      userId: auth!.userId,
      buffer: validated.buffer,
      kind: "DOCUMENT",
      mimeType: validated.mimeType,
      extension: validated.extension,
      folder: "documents",
      checksum: validated.checksum,
    });

    const download =
      asset.provider === "s3" && !env.S3_PUBLIC_HOST
        ? await signedDownloadUrl(asset.key, { expiresInSeconds: 3600, filename: file.name })
        : { url: asset.url, expiresAt: null };

    return created({ asset, download, originalName: file.name });
  },
  {
    auth: true,
    requireVerifiedEmail: true,
    rateLimit: { limit: 15, windowSeconds: 60, name: "uploads:file" },
  },
);
