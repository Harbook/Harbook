import type { NextRequest } from "next/server";
import type { AssetKind } from "@prisma/client";
import { withApi } from "@/server/core/middleware";
import { created } from "@/server/core/response";
import { badRequest } from "@/server/core/errors";
import { storeBinary } from "@/server/storage/storage.service";
import { readImage, toAvatar, toMasterImage, toThumbnail } from "@/server/storage/upload.service";

/**
 * multipart/form-data
 *   file  — the image
 *   kind  — IMAGE | COVER | AVATAR (defaults to IMAGE)
 */
export const POST = withApi(
  async (req: NextRequest, { auth }) => {
    const form = await req.formData();
    const file = form.get("file");
    const rawKind = String(form.get("kind") ?? "IMAGE").toUpperCase();

    if (!(file instanceof File)) throw badRequest("Attach an image in the 'file' field.", { field: "file" });
    if (!["IMAGE", "COVER", "AVATAR"].includes(rawKind)) {
      throw badRequest("kind must be IMAGE, COVER or AVATAR.", { field: "kind" });
    }
    const kind = rawKind as AssetKind;

    const validated = await readImage(file);

    const processed =
      kind === "AVATAR"
        ? await toAvatar(validated.buffer)
        : await toMasterImage(validated.buffer);

    const asset = await storeBinary({
      userId: auth!.userId,
      buffer: processed.buffer,
      kind,
      mimeType: processed.mimeType,
      extension: "webp",
      folder: kind.toLowerCase(),
      width: processed.width,
      height: processed.height,
      checksum: validated.checksum,
    });

    let thumbnail: { url: string; width: number; height: number } | null = null;
    if (kind === "COVER") {
      const thumb = await toThumbnail(validated.buffer);
      const thumbAsset = await storeBinary({
        userId: auth!.userId,
        buffer: thumb.buffer,
        kind: "IMAGE",
        mimeType: thumb.mimeType,
        extension: "webp",
        folder: "thumbnails",
        width: thumb.width,
        height: thumb.height,
      });
      thumbnail = { url: thumbAsset.url, width: thumb.width, height: thumb.height };
    }

    return created({ asset, thumbnail });
  },
  {
    auth: true,
    requireVerifiedEmail: true,
    rateLimit: { limit: 30, windowSeconds: 60, name: "uploads:image" },
  },
);