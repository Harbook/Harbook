import { getTranslations } from "next-intl/server";
import { FileQuestion, Home, Search } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Logo } from "@/components/shared/logo";

export default async function NotFoundPage() {
  const t = await getTranslations("errors");

  return (
    <div className="flex min-h-[70vh] items-center justify-center px-4 py-16">
      <Card className="ink-card grain max-w-md overflow-hidden">
        <div className="h-1.5 bg-gradient-to-r from-[hsl(var(--ink))] via-[hsl(var(--amber))] to-[hsl(var(--teal))]" />
        <CardContent className="flex flex-col items-center gap-4 p-8 text-center">
          <Logo showText />

          <span className="flex h-14 w-14 items-center justify-center rounded-full bg-[hsl(var(--ink)/0.12)]">
            <FileQuestion className="ink-text h-7 w-7" aria-hidden="true" />
          </span>

          <p className="ink-text text-5xl font-bold tabular-nums">404</p>
          <h1 className="text-balance text-2xl font-bold tracking-tight">{t("notFoundTitle")}</h1>
          <p className="text-pretty text-sm leading-7 text-muted-foreground">{t("notFoundDesc")}</p>

          <div className="flex flex-wrap justify-center gap-2 pt-2">
            {/* Button asChild forwards a single element child to Radix Slot. */}
            <Button asChild>
              <Link href="/">
                <Home className="me-1.5 h-4 w-4" aria-hidden="true" />
                {t("goHome")}
              </Link>
            </Button>
            <Button asChild variant="outline">
              <Link href="/explore">
                <Search className="me-1.5 h-4 w-4" aria-hidden="true" />
                {t("searchSite")}
              </Link>
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
