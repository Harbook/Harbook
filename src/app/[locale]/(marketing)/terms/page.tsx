import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Scale } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { buildPageMetadata } from "@/server/seo/metadata";
import { Card, CardContent } from "@/components/ui/card";

/**
 * CHANGE (seo): title-only metadata replaced with a description drawn from
 * this page's own intro copy (legal.termsIntro) + canonical/hreflang/OG.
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
    title: t("termsTitle"),
    description: t("termsIntro"),
    path: "/terms",
  });
}

const SECTIONS = [
  "acceptance",
  "accounts",
  "content",
  "licence",
  "payments",
  "payouts",
  "prohibited",
  "termination",
  "disclaimer",
  "liability",
  "governing",
] as const;

export default async function TermsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations();
  const updated = new Date().toISOString().slice(0, 10);

  return (
    <div className="mx-auto max-w-3xl space-y-8 px-4 pb-24 pt-28 sm:px-6">
      <header className="space-y-4">
        <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-[hsl(var(--ink)/0.12)]">
          <Scale className="ink-text h-5 w-5" aria-hidden="true" />
        </span>
        <h1 className="text-balance text-4xl font-bold tracking-tight">{t("legal.termsTitle")}</h1>
        <p className="text-sm text-muted-foreground">{t("legal.updated", { date: updated })}</p>
        <p className="text-pretty leading-8 text-muted-foreground">{t("legal.termsIntro")}</p>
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
                {index + 1}. {t(`legal.terms.${key}.title`)}
              </a>
            </li>
          ))}
        </ol>
      </nav>

      <div className="space-y-6">
        {SECTIONS.map((key, index) => (
          <section key={key} id={key} className="scroll-mt-24 space-y-2">
            <h2 className="text-xl font-semibold tracking-tight">
              {index + 1}. {t(`legal.terms.${key}.title`)}
            </h2>
            <p className="text-pretty leading-8 text-muted-foreground">
              {t(`legal.terms.${key}.body`)}
            </p>
          </section>
        ))}
      </div>

      <Card>
        <CardContent className="flex flex-wrap items-center justify-between gap-3 p-6 text-sm">
          <span className="text-muted-foreground">{t("legal.relatedNote")}</span>
          <span className="flex gap-3">
            <Link href="/privacy" className="font-medium text-primary hover:underline">
              {t("footer.privacy")}
            </Link>
            <Link href="/dmca" className="font-medium text-primary hover:underline">
              {t("footer.dmca")}
            </Link>
          </span>
        </CardContent>
      </Card>
    </div>
  );
}
