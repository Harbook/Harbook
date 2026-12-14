"use client";

import { useEffect, useState } from "react";
import { useAuth } from "@/hooks/use-auth";
import { useTranslations } from "next-intl";
import { ShieldCheck, X, Sparkles, Lock } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { Button } from "@/components/ui/button";
import { AvatarWithShield } from "./avatar-with-shield";

const NUDGE_DISMISSED_KEY = "up_2fa_nudge_dismissed_at";
const NUDGE_INTERVAL_DAYS = 7;

export function TwoFactorNudge() {
  const { user } = useAuth();
  const t = useTranslations("settings");
  const tCommon = useTranslations("common");
  const [isVisible, setIsVisible] = useState(false);

  useEffect(() => {
    if (!user || user.twoFactorEnabled) return;

    const lastDismissed = localStorage.getItem(NUDGE_DISMISSED_KEY);
    if (lastDismissed) {
      const dismissedDate = new Date(lastDismissed).getTime();
      const daysSince = (Date.now() - dismissedDate) / (1000 * 60 * 60 * 24);
      if (daysSince < NUDGE_INTERVAL_DAYS) return;
    }

    setIsVisible(true);
  }, [user]);

  const handleDismiss = () => {
    localStorage.setItem(NUDGE_DISMISSED_KEY, new Date().toISOString());
    setIsVisible(false);
  };

  if (!isVisible || !user) return null;

  return (
    <div className="relative overflow-hidden rounded-xl border border-warning/40 bg-gradient-to-br from-warning/10 via-background to-primary/5 p-6 shadow-sm transition-all hover:shadow-md">
      {/* Decorative background blurs */}
      <div className="absolute -right-12 -top-12 h-48 w-48 rounded-full bg-warning/10 blur-3xl" />
      <div className="absolute -bottom-12 -left-12 h-48 w-48 rounded-full bg-primary/10 blur-3xl" />
      
      <button
        onClick={handleDismiss}
        className="absolute right-3 top-3 rounded-full p-1.5 text-muted-foreground hover:bg-muted/50 hover:text-foreground transition-colors z-10"
        aria-label={tCommon("cancel" as never) || "Close"}
      >
        <X className="h-4 w-4" />
      </button>

      <div className="relative flex flex-col items-center gap-5 sm:flex-row sm:gap-6">
        {/* Attractive Avatar with Warning Shield */}
        <div className="relative shrink-0">
          <AvatarWithShield 
            src={user.avatarUrl} 
            name={user.name ?? user.username} 
            size="lg" 
            isSecure={false} 
          />
          <div className="absolute -top-1 -right-1 flex h-6 w-6 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-md ring-2 ring-background animate-pulse">
            <Sparkles className="h-3 w-3" />
          </div>
        </div>

        {/* Content */}
        <div className="flex-1 text-center sm:text-start">
          <div className="flex items-center justify-center gap-2 sm:justify-start mb-1.5">
            <Lock className="h-4 w-4 text-warning" />
            <h3 className="text-lg font-bold tracking-tight text-foreground">
              {t("twoFactor")}
            </h3>
          </div>
          <p className="text-sm text-muted-foreground max-w-xl leading-relaxed">
            {t("twoFactorDesc")}
          </p>
        </div>

        {/* Action */}
        <div className="shrink-0 w-full sm:w-auto">
          <Button asChild variant="default" className="w-full sm:w-auto shadow-sm font-semibold">
            <Link href="/settings">
              <ShieldCheck className="me-2 h-4 w-4" />
              {t("setup" as never) || "Enable 2FA"}
            </Link>
          </Button>
        </div>
      </div>
    </div>
  );
}