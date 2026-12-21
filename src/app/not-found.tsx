import type { Metadata } from "next";
import { headers } from "next/headers";

export const metadata: Metadata = {
  title: "Page not found | Harbook",
  robots: { index: false, follow: false },
};

const COPY = {
  en: {
    code: "404",
    title: "Page not found",
    body: "The page you're looking for doesn't exist, was moved, or is currently disabled.",
    home: "Go home",
    explore: "Explore content",
  },
  ar: {
    code: "404",
    title: "الصفحة غير موجودة",
    body: "الصفحة التي تبحث عنها غير موجودة، أو تم نقلها، أو معطّلة حالياً.",
    home: "الصفحة الرئيسية",
    explore: "استكشف المحتوى",
  },
} as const;

const STYLES = `
.up-nf-root{min-height:100dvh;display:flex;align-items:center;justify-content:center;padding:24px;
  font-family:system-ui,-apple-system,"Segoe UI",sans-serif;background:#faf9f7;color:#1c1917}
.up-nf-card{max-width:460px;width:100%;text-align:center;border:1px solid #e7e5e4;border-radius:20px;
  background:#fff;padding:36px 28px;box-shadow:0 1px 2px rgba(0,0,0,.04)}
.up-nf-image{width:320px;height:auto;max-width:100%;margin:0 auto 20px;display:block}
.up-nf-code{font-size:56px;font-weight:800;letter-spacing:-.02em;margin:0;line-height:1;
  background:linear-gradient(135deg,#1c1917 0%,#d97706 50%,#0f766e 100%);
  -webkit-background-clip:text;background-clip:text;color:transparent}
.up-nf-title{font-size:22px;font-weight:700;margin:12px 0 8px;letter-spacing:-.01em}
.up-nf-body{font-size:14px;line-height:1.7;color:#57534e;margin:0 0 24px}
.up-nf-actions{display:flex;flex-wrap:wrap;gap:10px;justify-content:center}
.up-nf-btn{display:inline-flex;align-items:center;justify-content:center;height:42px;padding:0 20px;
  border-radius:10px;font-size:14px;font-weight:600;cursor:pointer;text-decoration:none;
  border:1px solid transparent;font-family:inherit;transition:opacity .15s}
.up-nf-btn:hover{opacity:.9}
.up-nf-btn-primary{background:#1c1917;color:#fff}
.up-nf-btn-ghost{background:transparent;color:#1c1917;border-color:#d6d3d1}
.up-nf-divider{height:4px;border-radius:4px;margin:0 auto 24px;max-width:120px;
  background:linear-gradient(90deg,#1c1917 0%,#d97706 50%,#0f766e 100%)}
@media (prefers-color-scheme:dark){
  .up-nf-root{background:#0c0a09;color:#fafaf9}
  .up-nf-card{background:#1c1917;border-color:#292524}
  .up-nf-body{color:#a8a29e}
  .up-nf-btn-primary{background:#fafaf9;color:#1c1917}
  .up-nf-btn-ghost{color:#fafaf9;border-color:#44403c}
}
`;

export default async function RootNotFound() {
  const hdrs = await headers();
  const accept = (hdrs.get("accept-language") ?? "").toLowerCase();
  const isArabic = accept.startsWith("ar") || accept.includes(",ar");
  const copy = isArabic ? COPY.ar : COPY.en;
  const dir = isArabic ? "rtl" : "ltr";

  const referer = hdrs.get("referer") ?? "";
  const localeMatch = referer.match(/\/(en|ar)(?:\/|$)/);
  const locale = localeMatch?.[1] ?? (isArabic ? "ar" : "en");

  return (
    <html lang={isArabic ? "ar" : "en"} dir={dir}>
      <body style={{ margin: 0 }}>
        <style>{STYLES}</style>
        <div className="up-nf-root">
          <div className="up-nf-card" role="alert">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/placeholder.svg"
              alt="Harbook"
              className="up-nf-image"
              width={320}
              height={240}
            />

            <div className="up-nf-divider" aria-hidden="true" />
            <p className="up-nf-code">{copy.code}</p>
            <h1 className="up-nf-title">{copy.title}</h1>
            <p className="up-nf-body">{copy.body}</p>

            <div className="up-nf-actions">
              <a className="up-nf-btn up-nf-btn-primary" href={`/${locale}`}>
                {copy.home}
              </a>
              <a className="up-nf-btn up-nf-btn-ghost" href={`/${locale}/explore`}>
                {copy.explore}
              </a>
            </div>
          </div>
        </div>
      </body>
    </html>
  );
}
