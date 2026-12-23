import { getTranslations } from "next-intl/server";
import { BookOpen, Feather, Globe } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";
import { Logo } from "@/components/shared/logo";

const COLUMNS = [
  {
    titleKey: "nav.explore",
    links: [
      { labelKey: "nav.explore", href: "/explore" },
      { labelKey: "nav.articles", href: "/articles" },
      { labelKey: "nav.books", href: "/books" },
    ],
  },
  {
    titleKey: "nav.dashboard",
    links: [
      { labelKey: "nav.editor", href: "/editor" },
      { labelKey: "nav.library", href: "/library" },
      { labelKey: "nav.analytics", href: "/analytics" },
    ],
  },
  {
    titleKey: "nav.settings",
    links: [
      { labelKey: "nav.profile", href: "/profile" },
      { labelKey: "nav.security", href: "/settings/security" },
      { labelKey: "nav.billing", href: "/settings/billing" },
    ],
  },
] as const;

export async function Footer() {
  const t = await getTranslations();
  const year = new Date().getFullYear();

  return (
    <footer className="relative mt-24 overflow-hidden border-t bg-secondary/40">
      <div className="grain pointer-events-none absolute inset-0" aria-hidden="true" />
      <div className="rule-line absolute inset-x-0 top-0 h-px" aria-hidden="true" />

      <div className="relative mx-auto max-w-[1400px] px-4 py-14 sm:px-6">
        <div className="grid gap-10 lg:grid-cols-[1.4fr_repeat(3,1fr)]">
          <div className="space-y-4">
            <Logo className="mb-2" />
            <p className="max-w-xs text-pretty text-sm leading-7 text-muted-foreground">
              {t("common.tagline")}
            </p>
            <div className="flex flex-wrap gap-2 text-[11px] text-muted-foreground">
              <span className="inline-flex items-center gap-1.5 rounded-full border bg-card px-2.5 py-1">
                <Feather className="ink-text h-3 w-3" aria-hidden="true" />
                {t("nav.editor")}
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full border bg-card px-2.5 py-1">
                <BookOpen className="teal-text h-3 w-3" aria-hidden="true" />
                {t("nav.books")}
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full border bg-card px-2.5 py-1">
                <Globe className="amber-text h-3 w-3" aria-hidden="true" />
                {routing.locales.length}
              </span>
            </div>
          </div>

          {COLUMNS.map((column) => (
            <div key={column.titleKey} className="space-y-3">
              <h2 className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">
                {t(column.titleKey)}
              </h2>
              <ul className="space-y-2">
                {column.links.map((link) => (
                  <li key={link.href}>
                    <Link
                      href={link.href}
                      className="text-sm text-muted-foreground transition-colors hover:text-primary"
                    >
                      {t(link.labelKey)}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        <div className="mt-12 flex flex-col items-start justify-between gap-4 border-t pt-6 sm:flex-row sm:items-center">
          <p className="text-xs text-muted-foreground">
            {t("footer.rights", { year, appName: t("common.appName") })}
          </p>
          <div className="flex flex-wrap items-center gap-4 text-xs text-muted-foreground">
            {routing.locales.map((locale) => (
              <Link key={locale} href="/" locale={locale} className="hover:text-foreground">
                {t(`locales.${locale}`)}
              </Link>
            ))}
          </div>
        </div>
      </div>
    </footer>
  );
}
