"use client";

import * as Sentry from "@sentry/nextjs";
import { useEffect, useState } from "react";

/**
 * Root error boundary.
 *
 * This file replaces the root layout, so none of the app providers are mounted
 * (next-intl, branding, theme, query) and globals.css is not guaranteed to be
 * loaded. Everything here must stay dependency-free:
 * - inline styles instead of Tailwind classes,
 * - local bilingual copy instead of next-intl,
 * - a static mark instead of the branding-driven Logo component,
 * - plain buttons with window.location instead of next/link.
 */

const COPY = {
  en: {
    title: "Something went wrong",
    body: "An unexpected error occurred. Your saved data is safe. Reload the page to continue.",
    reload: "Reload page",
    home: "Go home",
    details: "Technical details",
  },
  ar: {
    title: "حدث خطأ ما",
    body: "وقع خطأ غير متوقع. بياناتك المحفوظة آمنة. أعد تحميل الصفحة للمتابعة.",
    reload: "إعادة تحميل الصفحة",
    home: "الصفحة الرئيسية",
    details: "تفاصيل تقنية",
  },
} as const;

const STYLES = `
.up-ge-root{min-height:100dvh;display:flex;align-items:center;justify-content:center;padding:24px;
  font-family:system-ui,-apple-system,"Segoe UI",sans-serif;background:#faf9f7;color:#1c1917}
.up-ge-card{max-width:420px;width:100%;text-align:center;border:1px solid #e7e5e4;border-radius:16px;
  background:#fff;padding:32px;box-shadow:0 1px 2px rgba(0,0,0,.04)}
.up-ge-mark{width:48px;height:48px;margin:0 auto 16px;border-radius:14px;background:#f5f5f4;
  display:flex;align-items:center;justify-content:center}
.up-ge-title{font-size:20px;font-weight:700;margin:0 0 8px}
.up-ge-body{font-size:14px;line-height:1.7;color:#57534e;margin:0 0 20px}
.up-ge-actions{display:flex;flex-wrap:wrap;gap:8px;justify-content:center}
.up-ge-btn{display:inline-flex;align-items:center;height:40px;padding:0 16px;border-radius:8px;
  font-size:14px;font-weight:500;cursor:pointer;text-decoration:none;border:1px solid transparent;
  font-family:inherit}
.up-ge-btn-primary{background:#1c1917;color:#fff}
.up-ge-btn-ghost{background:transparent;color:#1c1917;border-color:#d6d3d1}
.up-ge-details{margin-top:20px;font-size:12px;color:#78716c;text-align:start}
.up-ge-code{display:block;margin-top:8px;padding:8px;border-radius:8px;background:#f5f5f4;
  font-family:ui-monospace,monospace;word-break:break-word}
@media (prefers-color-scheme:dark){
  .up-ge-root{background:#0c0a09;color:#fafaf9}
  .up-ge-card{background:#1c1917;border-color:#292524}
  .up-ge-mark{background:#292524}
  .up-ge-body{color:#a8a29e}
  .up-ge-btn-primary{background:#fafaf9;color:#1c1917}
  .up-ge-btn-ghost{color:#fafaf9;border-color:#44403c}
  .up-ge-code{background:#292524}
}
`;

export default function GlobalError({ error }: { error: Error & { digest?: string } }) {
  // Read the document language after mount to avoid a hydration mismatch.
  const [lang, setLang] = useState<"en" | "ar">("en");

  useEffect(() => {
    Sentry.captureException(error);
  }, [error]);

  useEffect(() => {
    if (document.documentElement.lang?.toLowerCase().startsWith("ar")) setLang("ar");
  }, []);

  const copy = COPY[lang];
  const dir = lang === "ar" ? "rtl" : "ltr";

  return (
    <html lang={lang} dir={dir}>
      <body style={{ margin: 0 }}>
        <style>{STYLES}</style>
        <div className="up-ge-root">
          <div className="up-ge-card" role="alert">
            {/* Static mark: the branding provider is not available at this level.
                Swap for a static file such as /logo.svg if one exists in public. */}
            <div className="up-ge-mark">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path
                  d="M4 5.5A2.5 2.5 0 0 1 6.5 3H19v15H6.5A2.5 2.5 0 0 0 4 20.5v-15Z"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinejoin="round"
                />
                <path
                  d="M8 7.5h7M8 11h5"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                />
              </svg>
            </div>

            <h1 className="up-ge-title">{copy.title}</h1>
            <p className="up-ge-body">{copy.body}</p>

            {/* Plain buttons only: no <a> (fails @next/next/no-html-link-for-pages)
                and no next/link (the App Router context is unavailable when this
                boundary replaces the root layout). */}
            <div className="up-ge-actions">
              <button
                type="button"
                className="up-ge-btn up-ge-btn-primary"
                onClick={() => window.location.reload()}
              >
                {copy.reload}
              </button>
              <button
                type="button"
                className="up-ge-btn up-ge-btn-ghost"
                onClick={() => window.location.assign("/")}
              >
                {copy.home}
              </button>
            </div>

            {error.message && (
              <details className="up-ge-details">
                <summary>{copy.details}</summary>
                <code className="up-ge-code">{error.message}</code>
                {error.digest && <code className="up-ge-code">ref: {error.digest}</code>}
              </details>
            )}
          </div>
        </div>
      </body>
    </html>
  );
}
