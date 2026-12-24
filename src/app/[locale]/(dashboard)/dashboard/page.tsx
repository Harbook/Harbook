import type { Metadata } from "next";
import { cookies } from "next/headers";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Sparkles } from "lucide-react";
import { redirect as nextRedirect } from "next/navigation";
import { ACCESS_TOKEN_COOKIE } from "@/config/constants";
import { verifyAccessToken } from "@/server/auth/jwt.service";
import { getMyProfile } from "@/server/users/user.service";
import { getAuthorStats } from "@/server/analytics/author-analytics.service";
import { getRevenueSummary } from "@/server/analytics/revenue-analytics.service";
import { listDrafts } from "@/server/editor/editor.service";
import { listNotifications } from "@/server/notifications/notification.service";
import { listOrders } from "@/server/marketplace/order.service";
import { ROLE_PERMISSIONS } from "@/config/permissions";
import { Badge } from "@/components/ui/badge";
import { StatsCards } from "@/components/dashboard/stats-cards";
import { RecentActivity } from "@/components/dashboard/recent-activity";
import { QuickActions } from "@/components/dashboard/quick-actions";
import { getCollaborationDashboardSummary } from "@/server/collaboration/workspace.service";
import { CollaborationSummary } from "@/components/dashboard/collaboration-summary";
import { TwoFactorNudge } from "@/components/shared/two-factor-nudge";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "nav" });
  return { title: t("dashboard"), robots: { index: false, follow: false } };
}

export default async function DashboardPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);

  const store = await cookies();
  const token = store.get(ACCESS_TOKEN_COOKIE)?.value;

  const session = token ? await verifyAccessToken(token) : null;

  if (!session) {
    nextRedirect(`/${locale}/login`);
  }

  const userId = session.sub;
  const permissions = [...ROLE_PERMISSIONS[session.role]];

  const t = await getTranslations("dashboard");

  const [profile, stats, revenue, drafts, notifications, sales, collaboration] = await Promise.all([
    getMyProfile(userId),
    getAuthorStats(userId),
    getRevenueSummary(userId, 30),
    listDrafts(userId, { page: 1, pageSize: 5, sort: "updated", order: "desc" }),
    listNotifications(userId, { page: 1, pageSize: 6, order: "desc" }),
    listOrders({ page: 1, pageSize: 5, role: "seller", order: "desc" }, { userId, permissions }),
    getCollaborationDashboardSummary(userId),
  ]);

  return (
    <div className="space-y-8">
      <header className="relative isolate overflow-hidden rounded-xl border">
        <div className="aurora absolute inset-0 -z-10 opacity-70" aria-hidden="true" />
        <div className="grain absolute inset-0 -z-10" aria-hidden="true" />
        <div className="flex flex-wrap items-end justify-between gap-4 p-6 sm:p-8">
          <div className="space-y-2">
            <Badge
              variant="outline"
              className="gap-1.5 border-[hsl(var(--ink)/0.35)] bg-card/70 backdrop-blur"
            >
              <Sparkles className="amber-text h-3 w-3" aria-hidden="true" />
              {profile.roleKey}
            </Badge>
            <h1 className="text-balance text-3xl font-bold tracking-tight sm:text-4xl">
              {t("welcome", { name: profile.name ?? profile.username })}
            </h1>
            <p className="max-w-xl text-sm leading-7 text-muted-foreground">{t("welcomeDesc")}</p>
          </div>
          {!profile.emailVerified && (
            <Badge variant="warning" className="shrink-0">
              {t("verifyEmailHint")}
            </Badge>
          )}
        </div>
      </header>

      <StatsCards
        stats={stats}
        revenueCents={revenue.totalRevenue}
        currencyCode={revenue.currencyCode}
        locale={locale}
      />

      {/* Nudge appears here only if 2FA is disabled */}
      <TwoFactorNudge />

      <CollaborationSummary summary={collaboration} />

      <section className="space-y-3">
        <h2 className="text-lg font-semibold tracking-tight">{t("quickActions")}</h2>
        <QuickActions />
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold tracking-tight">{t("latest")}</h2>
        <RecentActivity
          locale={locale}
          drafts={drafts.items.map((draft) => ({
            id: draft.id,
            title: draft.title,
            type: draft.type,
            wordCount: draft.wordCount,
            updatedAt: draft.updatedAt,
            publishedAt: draft.publishedAt,
          }))}
          sales={sales.items.map((order) => ({
            id: order.id,
            number: order.number,
            productTitle: order.product.title,
            netCents: order.sellerNetCents,
            currencyCode: order.currencyCode,
            createdAt: order.createdAt,
          }))}
          notifications={notifications.items.map((notification) => ({
            id: notification.id,
            title: notification.title,
            body: notification.body,
            readAt: notification.readAt,
            createdAt: notification.createdAt,
          }))}
        />
      </section>
    </div>
  );
}
