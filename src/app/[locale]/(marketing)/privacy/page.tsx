import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { ShieldCheck } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { buildPageMetadata } from "@/server/seo/metadata";
import { Card, CardContent } from "@/components/ui/card";

/**
 * CHANGE (seo): this page had a title ONLY, so Google showed the site-wide
 * tagline as its description. The description now comes from the page's own
 * intro copy (legal.privacyIntro), clamped to SERP length by the factory.
 */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "legal" });
  return buildPageMetadata({
    locale,
    title: t("privacyTitle"),
    description: t("privacyIntro"),
    path: "/privacy",
  });
}

const SECTIONS = [
  "collect",
  "use",
  "share",
  "cookies",
  "retention",
  "rights",
  "security",
  "children",
  "changes",
] as const;

export default async function PrivacyPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations();
  const updated = new Date().toISOString().slice(0, 10);

  return (
    <div className="mx-auto max-w-3xl space-y-8 px-4 pb-24 pt-28 sm:px-6">
      <header className="space-y-4">
        <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-[hsl(var(--teal)/0.14)]">
          <ShieldCheck className="teal-text h-5 w-5" aria-hidden="true" />
        </span>
        <h1 className="text-balance text-4xl font-bold tracking-tight">
          {t("legal.privacyTitle")}
        </h1>
        <p className="text-sm text-muted-foreground">{t("legal.updated", { date: updated })}</p>
        <p className="text-pretty leading-8 text-muted-foreground">{t("legal.privacyIntro")}</p>
        <div className="rule-line h-px w-full" />
      </header>

      <nav className="rounded-xl border bg-muted/30 p-4">
        <ol className="grid gap-1.5 text-sm sm:grid-cols-2">
          {SECTIONS.map((key, index) => (
            <li key={key}>
              <a
                href={`#${key}`}
                className="text-muted-foreground transition-colors hover:text-primary"
              >
                {index + 1}. {t(`legal.privacy.${key}.title`)}
              </a>
            </li>
          ))}
        </ol>
      </nav>

      <div className="space-y-6">
        {SECTIONS.map((key, index) => (
          <section key={key} id={key} className="scroll-mt-24 space-y-2">
            <h2 className="text-xl font-semibold tracking-tight">
              {index + 1}. {t(`legal.privacy.${key}.title`)}
            </h2>
            <p className="text-pretty leading-8 text-muted-foreground">
              {t(`legal.privacy.${key}.body`)}
            </p>
          </section>
        ))}
      </div>

      <Card>
        <CardContent className="space-y-2 p-6 text-sm leading-7 text-muted-foreground">
          <p>{t("legal.contactNote")}</p>
          <Link href="/contact" className="font-medium text-primary hover:underline">
            {t("nav.contact")}
          </Link>
        </CardContent>
      </Card>
    </div>
  );
}
