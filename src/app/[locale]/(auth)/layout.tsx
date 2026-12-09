import type { ReactNode } from "react";
import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { Logo } from "@/components/shared/logo";

export default async function AuthLayout({ children }: { children: ReactNode }) {
  const t = await getTranslations("footer");

  return (
    <div className="flex min-h-dvh flex-col bg-muted/30">
      <header className="p-6">
        <Link href="/" aria-label="Home" className="inline-flex">
          <Logo />
        </Link>
      </header>

      <main className="flex flex-1 items-center justify-center px-4 py-8">{children}</main>

      <footer className="flex items-center justify-center gap-4 py-6 text-xs text-muted-foreground">
        <Link href="/terms" className="hover:text-foreground">
          {t("terms")}
        </Link>
        <Link href="/privacy" className="hover:text-foreground">
          {t("privacy")}
        </Link>
        <Link href="/contact" className="hover:text-foreground">
          {t("contact")}
        </Link>
      </footer>
    </div>
  );
}
