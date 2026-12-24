import { withSentryConfig } from "@sentry/nextjs/config";
import createNextIntlPlugin from "next-intl/plugin";

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

const securityHeaders = [
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(self), microphone=(self), geolocation=(self)" },
  { key: "X-DNS-Prefetch-Control", value: "on" },
  {
    key: "Strict-Transport-Security",
    value: "max-age=63072000; includeSubDomains; preload",
  },
];

const remotePatterns = [
  { protocol: "https", hostname: "res.cloudinary.com" },
  { protocol: "https", hostname: "**.s3.amazonaws.com" },
  { protocol: "https", hostname: "**.r2.cloudflarestorage.com" },
];

if (process.env.S3_PUBLIC_HOST) {
  remotePatterns.push({ protocol: "https", hostname: process.env.S3_PUBLIC_HOST });
}

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,

  // Allow LAN access in dev (fixes the cross-origin warning).
  allowedDevOrigins: ["192.168.1.4", "localhost", "127.0.0.1"],

  // Keep heavy Node-only packages OUT of the webpack graph.
  serverExternalPackages: [
    "sharp",
    "pino",
    "pino-pretty",
    "bcryptjs",
    "nodemailer",
    "resend",
    "cloudinary",
    "@aws-sdk/client-s3",
    "@aws-sdk/s3-request-presigner",
    "stripe",
    "pdf-lib",
    "docx",
    "epub-gen-memory",
    "jszip",
    "otplib",
    "qrcode",
  ],

  // Tree-shake icon/chart barrels. Only well-tested packages here.
  experimental: {
    optimizePackageImports: ["lucide-react", "recharts"],
  },

  images: {
    remotePatterns,
    formats: ["image/avif", "image/webp"],
  },

  async headers() {
    return [{ source: "/(.*)", headers: securityHeaders }];
  },

  webpack: (config, { dev }) => {
    if (dev) {
      // Silence harmless warnings only. NEVER touch config.cache —
      // Next.js owns it and overriding it breaks module resolution.
      config.ignoreWarnings = [
        { module: /node_modules\/@eloqnt\/messages/ },
        { message: /Critical dependency: the request of a dependency is an expression/ },
        { message: /Serializing big strings/ },
      ];
    }
    return config;
  },
};

// Only wrap with Sentry when a DSN is configured.
const sentryEnabled = Boolean(process.env.SENTRY_DSN);
const intlConfig = withNextIntl(nextConfig);

export default sentryEnabled
  ? withSentryConfig(intlConfig, {
      org: "harbook",
      project: "javascript-nextjs",
      silent: !process.env.CI,
      widenClientFileUpload: true,
      tunnelRoute: "/sentry-tunnel",
      webpack: {
        automaticVercelMonitors: true,
        treeshake: { removeDebugLogging: true },
      },
    })
  : intlConfig;
