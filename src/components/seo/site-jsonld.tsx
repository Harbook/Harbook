import { getBranding } from "@/server/branding/branding.service";
import { SITE_URL, SITE_SOCIALS, absoluteUrl } from "@/config/site";

/**
 * CHANGE (seo): WebSite + Organization structured data — the primary signal
 * Google uses to pick a SITE NAME (currently showing "Vercel" because no
 * WebSite data exists and Google falls back to the hosting domain).
 *
 * Google's requirements honored here:
 *  - Rendered on the HOME PAGE (site-name data is only read there).
 *  - One name for the whole site + alternateName variants; the domain itself
 *    is included as a backup name exactly as Google recommends.
 *  - Organization.sameAs lists the official social profiles (SITE_SOCIALS)
 *    so Google ties "Harbook" to a real, verifiable entity.
 *  - Stays driven by the dynamic branding system — admin changes propagate.
 *
 * Organization.logo uses the raster brand mark (/Harbook.png): Google's
 * logo/favicon formats are raster-first. Keep that file square, >= 112x112.
 */
export async function SiteJsonLd() {
  const branding = await getBranding();
  const sameAs = SITE_SOCIALS.filter((url) => /^https?:\/\//i.test(url));

  const graph = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization",
        "@id": `${SITE_URL}/#organization`,
        name: branding.appName,
        url: `${SITE_URL}/`,
        logo: {
          "@type": "ImageObject",
          url: absoluteUrl("/Harbook.png"),
          caption: branding.appName,
        },
        ...(sameAs.length > 0 ? { sameAs } : {}),
      },
      {
        "@type": "WebSite",
        "@id": `${SITE_URL}/#website`,
        url: `${SITE_URL}/`,
        name: branding.appName,
        alternateName: ["Harbook Publishing", "هاربوك", "harbook.vercel.app"],
        description: branding.tagline,
        inLanguage: ["en", "ar"],
        publisher: { "@id": `${SITE_URL}/#organization` },
      },
    ],
  };

  // Escape "<" so admin-controlled branding strings can never break out of
  // the script tag (standard JSON-LD hardening).
  const json = JSON.stringify(graph).replace(/</g, "\\u003c");

  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: json }}
    />
  );
}