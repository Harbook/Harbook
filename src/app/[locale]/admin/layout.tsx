import type { ReactNode } from "react";
import { cookies } from "next/headers";
import { redirect } from "@/i18n/navigation";
import { ACCESS_TOKEN_COOKIE } from "@/config/constants";
import { verifyAccessToken } from "@/server/auth/jwt.service";
import { hasPermission } from "@/config/permissions";
import { AdminSidebar } from "@/components/admin/admin-sidebar";
import { AdminHeader } from "@/components/admin/admin-header";

export default async function AdminLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;

  const store = await cookies();
  const token = store.get(ACCESS_TOKEN_COOKIE)?.value;

  if (!token) {
    redirect({ href: "/login", locale });
    return null;
  }

  const payload = await verifyAccessToken(token);

  if (!payload) {
    redirect({ href: "/login", locale });
    return null;
  }

  if (!hasPermission([payload.role], "admin:access")) {
    redirect({ href: "/dashboard", locale });
    return null;
  }

  return (
    <div className="flex min-h-dvh bg-muted/20">
      <AdminSidebar />
      <div className="flex min-w-0 flex-1 flex-col">
        <AdminHeader />
        <main className="min-w-0 flex-1 p-4 md:p-8">
          {children}
        </main>
      </div>
    </div>
  );
}