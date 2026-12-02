"use client";

import * as Sentry from "@sentry/nextjs";
import NextError from "next/error";
import { useEffect } from "react";

export default function GlobalError({
  error,
}: {
  error: Error & { digest?: string };
}) {
  useEffect(() => {
    Sentry.captureException(error);
  }, [error]);

  // Detect RTL from cookie or fallback to LTR.
  const dir =
    typeof document !== "undefined" && document.documentElement.dir === "rtl"
      ? "rtl"
      : "ltr";
  const lang =
    typeof document !== "undefined"
      ? document.documentElement.lang || "en"
      : "en";

  return (
    <html lang={lang} dir={dir}>
      <body>
        <NextError statusCode={0} />
      </body>
    </html>
  );
}