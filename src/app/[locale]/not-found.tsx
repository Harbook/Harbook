import { getTranslations } from "next-intl/server";
import { FileQuestion, Home, Search } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { CardContent, Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

export default async function NotFoundPage() {
  const t = await getTranslations("errors");

  return (
    <div className="flex min-h-[60vh] items-center justify-center px-4 py-16">
      <Card className="ink-card grain max-w-md">
        <CardContent className="flex flex-col items-center gap-4 p-8 text-center">
          <span className="flex h-14 w-14 items-center justify-center rounded-full bg-[hsl(var(--ink)/0.12)]">
            <FileQuestion className="h-7 w-7 ink-text" aria-hidden="true" />
          </span>
          <p className="text-5xl font-bold tabular-nums ink-text">404</p>
          <h1 className="text-balance text-2xl font-bold tracking-tight">{t("notFoundTitle")}</h1>
          <p className="text-pretty text-sm leading-7 text-muted-foreground">
            {t("notFoundDesc")}
          </p>
          <div className="flex flex-wrap justify-center gap-2 pt-2">
            <Link href="/">
              <Button>
                <Home className="me-1.5 h-4 w-4" aria-hidden="true" />
                {t("goHome")}
              </Button>
            </Link>
            <Link href="/explore">
              <Button variant="outline">
                <Search className="me-1.5 h-4 w-4" aria-hidden="true" />
                {t("searchSite")}
              </Button>
            </Link>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}