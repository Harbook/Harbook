import { getTranslations } from "next-intl/server";
import { ShieldAlert, Home } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { CardContent, Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

export default async function ForbiddenPage() {
  const t = await getTranslations("errors");

  return (
    <div className="flex min-h-[60vh] items-center justify-center px-4 py-16">
      <Card className="ink-card grain max-w-md">
        <CardContent className="flex flex-col items-center gap-4 p-8 text-center">
          <span className="flex h-14 w-14 items-center justify-center rounded-full bg-[hsl(var(--amber)/0.16)]">
            <ShieldAlert className="amber-text h-7 w-7" aria-hidden="true" />
          </span>
          <p className="amber-text text-5xl font-bold tabular-nums">403</p>
          <h1 className="text-balance text-2xl font-bold tracking-tight">{t("forbiddenTitle")}</h1>
          <p className="text-pretty text-sm leading-7 text-muted-foreground">
            {t("forbiddenDesc")}
          </p>
          <div className="flex flex-wrap justify-center gap-2 pt-2">
            <Link href="/">
              <Button>
                <Home className="me-1.5 h-4 w-4" aria-hidden="true" />
                {t("goHome")}
              </Button>
            </Link>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
