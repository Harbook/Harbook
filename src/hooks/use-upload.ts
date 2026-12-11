"use client";

import { useCallback, useRef, useState } from "react";
import { ApiClientError } from "@/lib/api-client";

export interface UploadedAsset {
  id: string;
  kind: string;
  provider: string;
  key: string;
  url: string;
  mimeType: string;
  sizeBytes: number;
  width: number | null;
  height: number | null;
  createdAt: string;
}

export interface UploadResponse {
  asset: UploadedAsset;
  thumbnail?: { url: string; width: number; height: number } | null;
}

export interface UseUploadResult {
  upload(file: File, kind?: "IMAGE" | "COVER" | "AVATAR" | "FILE"): Promise<UploadResponse>;
  progress: number;
  uploading: boolean;
  error: string | null;
  reset(): void;
  abort(): void;
}

/**
 * XHR-based upload so the writer sees real byte progress (fetch cannot report
 * request-body progress). Surfaces the API's structured error message.
 */
export function useUpload(): UseUploadResult {
  const [progress, setProgress] = useState(0);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const xhrRef = useRef<XMLHttpRequest | null>(null);

  const reset = useCallback(() => {
    setProgress(0);
    setError(null);
  }, []);

  const abort = useCallback(() => {
    xhrRef.current?.abort();
    xhrRef.current = null;
    setUploading(false);
  }, []);

  const upload = useCallback(
    (file: File, kind: "IMAGE" | "COVER" | "AVATAR" | "FILE" = "IMAGE") =>
      new Promise<UploadResponse>((resolve, reject) => {
        const form = new FormData();
        form.append("file", file);
        if (kind !== "FILE") form.append("kind", kind);

        const endpoint = kind === "FILE" ? "/api/v1/uploads/file" : "/api/v1/uploads/image";
        const xhr = new XMLHttpRequest();
        xhrRef.current = xhr;

        setUploading(true);
        setProgress(0);
        setError(null);

        xhr.open("POST", endpoint, true);
        xhr.withCredentials = true;
        xhr.responseType = "text";

        xhr.upload.onprogress = (event) => {
          if (event.lengthComputable) {
            setProgress(Math.round((event.loaded / event.total) * 100));
          }
        };

        xhr.onload = () => {
          setUploading(false);
          xhrRef.current = null;

          let payload: unknown = null;
          try {
            payload = JSON.parse(xhr.responseText);
          } catch {
            payload = null;
          }

          const envelope = payload as {
            success?: boolean;
            data?: UploadResponse;
            error?: { code?: string; message?: string };
          } | null;

          if (xhr.status >= 200 && xhr.status < 300 && envelope?.success && envelope.data) {
            setProgress(100);
            resolve(envelope.data);
            return;
          }

          const message = envelope?.error?.message ?? `Upload failed (${xhr.status}).`;
          const failure = new ApiClientError(
            envelope?.error?.code ?? "UPLOAD_FAILED",
            message,
            xhr.status,
          );
          setError(message);
          reject(failure);
        };

        xhr.onerror = () => {
          setUploading(false);
          xhrRef.current = null;
          const message = "Network error during upload.";
          setError(message);
          reject(new ApiClientError("NETWORK_ERROR", message, 0));
        };

        xhr.onabort = () => {
          setUploading(false);
          xhrRef.current = null;
          const message = "Upload cancelled.";
          setError(message);
          reject(new ApiClientError("ABORTED", message, 0));
        };

        xhr.send(form);
      }),
    [],
  );

  return { upload, progress, uploading, error, reset, abort };
}
