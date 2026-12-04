import { getTranslations } from "next-intl/server";
import { Bell, FileText, Receipt } from "lucide-react";
import { Link } from "@/i18n/navigation";
// import { Badge, Card, CardContent } from "@/components/ui";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { formatCurrency, formatRelativeTime } from "@/lib/format";
import { truncate } from "@/lib/utils";

export interface RecentDraft {
  id: string;
  title: string;
  type: string;
  wordCount: number;
  updatedAt: string;
  publishedAt: string | null;
}

export interface RecentSale {
  id: string;
  number: string;
  productTitle: string;
  netCents: number;
  currencyCode: string;
  createdAt: string;
}

export interface RecentNotification {
  id: string;
  title: string;
  body: string | null;
  readAt: string | null;
  createdAt: string;
}

export interface RecentActivityProps {
  drafts: RecentDraft[];
  sales: RecentSale[];
  notifications: RecentNotification[];
  locale: string;
}

export async function RecentActivity({
  drafts,
  sales,
  notifications,
  locale,
}: RecentActivityProps) {
  const t = await getTranslations("dashboard");
  const tEditor = await getTranslations("editor");
  const tCommon = await getTranslations("common");

  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <Card className="lg:col-span-1">
        <CardContent className="p-0">
          <div className="flex items-center justify-between border-b px-5 py-3.5">
            <h2 className="flex items-center gap-2 text-sm font-semibold">
              <FileText className="ink-text h-4 w-4" aria-hidden="true" />
              {t("recentDrafts")}
            </h2>
            <Link href="/editor" className="text-xs font-medium text-primary hover:underline">
              {tCommon("viewAll")}
            </Link>
          </div>
          {drafts.length === 0 ? (
            <p className="px-5 py-8 text-center text-xs text-muted-foreground">
              {tEditor("emptyDrafts")}
            </p>
          ) : (
            <ul className="divide-y">
              {drafts.map((draft) => (
                <li key={draft.id}>
                  <Link
                    href={`/editor/${draft.id}`}
                    className="block px-5 py-3 transition-colors hover:bg-accent"
                  >
                    <p className="truncate text-sm font-medium">{draft.title}</p>
                    <div className="mt-1 flex items-center gap-2 text-[11px] text-muted-foreground">
                      <Badge
                        variant={draft.publishedAt ? "success" : "secondary"}
                        className="text-[9px]"
                      >
                        {draft.publishedAt ? tCommon("published") : tCommon("draft")}
                      </Badge>
                      <span className="tabular-nums">{draft.wordCount}</span>
                      <span>·</span>
                      <span>{formatRelativeTime(draft.updatedAt, locale)}</span>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card className="lg:col-span-1">
        <CardContent className="p-0">
          <div className="flex items-center justify-between border-b px-5 py-3.5">
            <h2 className="flex items-center gap-2 text-sm font-semibold">
              <Receipt className="teal-text h-4 w-4" aria-hidden="true" />
              {t("recentSales")}
            </h2>
            <Link href="/earnings" className="text-xs font-medium text-primary hover:underline">
              {tCommon("viewAll")}
            </Link>
          </div>
          {sales.length === 0 ? (
            <p className="px-5 py-8 text-center text-xs text-muted-foreground">{t("noSalesYet")}</p>
          ) : (
            <ul className="divide-y">
              {sales.map((sale) => (
                <li key={sale.id} className="flex items-center justify-between gap-3 px-5 py-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">
                      {truncate(sale.productTitle, 32)}
                    </p>
                    <p className="font-mono text-[11px] text-muted-foreground">{sale.number}</p>
                  </div>
                  <span className="teal-text shrink-0 text-sm font-semibold tabular-nums">
                    {formatCurrency(sale.netCents, sale.currencyCode, locale)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card className="lg:col-span-1">
        <CardContent className="p-0">
          <div className="flex items-center justify-between border-b px-5 py-3.5">
            <h2 className="flex items-center gap-2 text-sm font-semibold">
              <Bell className="amber-text h-4 w-4" aria-hidden="true" />
              {t("activity")}
            </h2>
            <Link
              href="/notifications"
              className="text-xs font-medium text-primary hover:underline"
            >
              {tCommon("viewAll")}
            </Link>
          </div>
          {notifications.length === 0 ? (
            <p className="px-5 py-8 text-center text-xs text-muted-foreground">{t("noActivity")}</p>
          ) : (
            <ul className="divide-y">
              {notifications.map((notification) => (
                <li key={notification.id} className="px-5 py-3">
                  <div className="flex items-start gap-2">
                    {!notification.readAt && (
                      <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[hsl(var(--vermillion))]" />
                    )}
                    <div className="min-w-0">
                      <p className="text-sm leading-snug">{notification.title}</p>
                      {notification.body && (
                        <p className="mt-0.5 truncate text-[11px] text-muted-foreground">
                          {notification.body}
                        </p>
                      )}
                      <p className="mt-0.5 text-[11px] text-muted-foreground">
                        {formatRelativeTime(notification.createdAt, locale)}
                      </p>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
