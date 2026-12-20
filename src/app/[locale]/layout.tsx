import type { CSSProperties, ReactNode } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Inter, IBM_Plex_Sans_Arabic } from "next/font/google";
import { NextIntlClientProvider } from "next-intl";
import { getMessages, setRequestLocale } from "next-intl/server";
import { isRtlLocale, routing } from "@/i18n/routing";
import { getBranding } from "@/server/branding/branding.service";
import { ThemeProvider } from "@/components/providers/theme-provider";
import { QueryProvider } from "@/components/providers/query-provider";
import { ToastProvider } from "@/components/providers/toast-provider";
import { AuthProvider } from "@/components/providers/auth-provider";
import { BrandingProvider } from "@/components/providers/branding-provider";
import "../globals.css";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });

const arabic = IBM_Plex_Sans_Arabic({
  subsets: ["arabic"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-arabic",
  display: "swap",
});

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const branding = await getBranding();

  // Resolve a real origin in production; localhost only for local development.
  const appUrl =
    process.env.NEXT_PUBLIC_APP_URL ??
    (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : "http://localhost:3000");

  return {
    metadataBase: new URL(appUrl),
    verification: {
      google: "P35JDmEamWQodm36Ipa9vRXkV4TDwUHk6AdpLr-f0m4",
    },
    title: { default: branding.appName, template: `%s | ${branding.appName}` },
    description: branding.tagline,
    keywords: [
      "Harbook",
      "harbook",
      "harbook ai",
      "publishing",
      "articles",
      "books",
      "ebooks",
      "writing",
      "marketplace",
      "subscriptions",
      "self-publishing",
    ],
    applicationName: branding.appName,
    authors: [{ name: branding.appName }],
    // No `images` here on purpose. Declaring it (even as an empty array) would
    // override every generated opengraph-image / twitter-image in the app.
    openGraph: {
      type: "website",
      siteName: branding.appName,
      title: branding.appName,
      description: branding.tagline,
      locale: isRtlLocale(locale) ? "ar_EG" : "en_US",
    },
    twitter: {
      card: "summary_large_image",
      title: branding.appName,
      description: branding.tagline,
    },
    robots: { index: true, follow: true },
    manifest: "/manifest.webmanifest",
    // Fall back to the static app icon when branding has no favicon configured.
    icons: branding.faviconUrl
      ? { icon: branding.faviconUrl, apple: branding.faviconUrl }
      : { icon: "/favicon.ico", apple: "/favicon.ico" },
  };
}

export default async function RootLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;

  if (!(routing.locales as readonly string[]).includes(locale)) {
    notFound();
  }
  setRequestLocale(locale);

  const [messages, branding] = await Promise.all([getMessages(), getBranding()]);
  const dir = isRtlLocale(locale) ? "rtl" : "ltr";

  const fontVariable = {
    "--font-sans": isRtlLocale(locale) ? "var(--font-arabic)" : "var(--font-inter)",
  } as CSSProperties;

  return (
    <html
      lang={locale}
      dir={dir}
      suppressHydrationWarning
      className={`${inter.variable} ${arabic.variable}`}
    >
      <body style={fontVariable} className="min-h-dvh font-sans antialiased">
        <NextIntlClientProvider messages={messages}>
          <ThemeProvider>
            <BrandingProvider initial={branding}>
              <QueryProvider>
                <ToastProvider>
                  <AuthProvider>{children}</AuthProvider>
                </ToastProvider>
              </QueryProvider>
            </BrandingProvider>
          </ThemeProvider>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
