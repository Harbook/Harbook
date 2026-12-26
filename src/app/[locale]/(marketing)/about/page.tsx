import type { Metadata } from "next";
import { BookOpen, Feather, Globe, Scale, ShieldCheck, Wallet } from "lucide-react";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { buildPageMetadata } from "@/server/seo/metadata";
// import { Badge, Card, CardContent } from "@/components/ui";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

/**
 * CHANGE (seo): keeps the existing unique description (about.subtitle) and
 * adds the locale-aware canonical + hreflang + matching OG/Twitter that were
 * missing. No content or layout changes.
 */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "about" });
  return buildPageMetadata({
    locale,
    title: t("title"),
    description: t("subtitle"),
    path: "/about",
  });
}

const PILLARS = [
  { icon: Feather, tone: "ink", key: "write" },
  { icon: BookOpen, tone: "teal", key: "publish" },
  { icon: Wallet, tone: "amber", key: "earn" },
  { icon: Globe, tone: "violet", key: "languages" },
  { icon: ShieldCheck, tone: "vermillion", key: "safety" },
  { icon: Scale, tone: "lime", key: "rights" },
] as const;

const TONE: Record<string, string> = {
  ink: "text-[hsl(var(--ink))] bg-[hsl(var(--ink)/0.12)]",
  teal: "text-[hsl(var(--teal))] bg-[hsl(var(--teal)/0.14)]",
  amber: "text-[hsl(var(--amber))] bg-[hsl(var(--amber)/0.16)]",
  violet: "text-[hsl(var(--violet))] bg-[hsl(var(--violet)/0.14)]",
  vermillion: "text-[hsl(var(--vermillion))] bg-[hsl(var(--vermillion)/0.12)]",
  lime: "text-[hsl(var(--lime))] bg-[hsl(var(--lime)/0.14)]",
};

export default async function AboutPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations();

  return (
    <div className="relative isolate overflow-hidden">
      <div className="aurora absolute inset-0 -z-10 opacity-60" aria-hidden="true" />
      <div className="grain absolute inset-0 -z-10" aria-hidden="true" />

      <div className="mx-auto max-w-[1100px] space-y-14 px-4 pb-24 pt-28 sm:px-6">
        <header className="max-w-3xl space-y-5">
          <Badge
            variant="outline"
            className="stage-in stage-1 border-[hsl(var(--ink)/0.35)] bg-card/70 backdrop-blur"
          >
            {t("common.appName")}
          </Badge>
          <h1 className="stage-in stage-2 text-balance text-4xl font-bold leading-tight tracking-tight sm:text-6xl">
            {t("about.title")}
          </h1>
          <p className="stage-in stage-3 text-pretty text-lg leading-8 text-muted-foreground">
            {t("about.subtitle")}
          </p>
          <p className="stage-in stage-4 text-pretty leading-8 text-muted-foreground">
            {t("about.body")}
          </p>
        </header>

        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {PILLARS.map(({ icon: Icon, tone, key }) => (
            <Card key={key} className="ink-card ink-card-hover grain reveal-on-scroll">
              <CardContent className="space-y-3 p-6">
                <span
                  className={`flex h-11 w-11 items-center justify-center rounded-xl ${TONE[tone]}`}
                >
                  <Icon className="h-5 w-5" aria-hidden="true" />
                </span>
                <h2 className="text-lg font-semibold tracking-tight">
                  {t(`about.pillars.${key}.title`)}
                </h2>
                <p className="text-sm leading-7 text-muted-foreground">
                  {t(`about.pillars.${key}.body`)}
                </p>
              </CardContent>
            </Card>
          ))}
        </div>

        <Card className="ink-card grain reveal-on-scroll">
          <CardContent className="flex flex-wrap items-center justify-between gap-5 p-8">
            <div className="max-w-xl space-y-2">
              <h2 className="text-2xl font-bold tracking-tight">{t("about.ctaTitle")}</h2>
              <p className="text-sm leading-7 text-muted-foreground">{t("about.ctaBody")}</p>
            </div>
            <div className="flex gap-2">
              <Link
                href="/register"
                className="inline-flex h-11 items-center rounded-lg bg-primary px-6 text-sm font-semibold text-primary-foreground"
              >
                {t("nav.register")}
              </Link>
              <Link
                href="/explore"
                className="inline-flex h-11 items-center rounded-lg border px-6 text-sm font-semibold hover:bg-accent"
              >
                {t("nav.explore")}
              </Link>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
