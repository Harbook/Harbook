"use client";

import { useQuery } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { Bot, CheckCircle2, XCircle } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { api } from "@/lib/api-client";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";

interface BotStatus {
  name: string;
  enabled: boolean;
  avatarUrl: string;
  autoReview: boolean;
  autoMerge: boolean;
}

export function BotStatusCard() {
  const t = useTranslations("admin.bot");

  const { data, isLoading } = useQuery({
    queryKey: ["admin", "bot", "status"],
    queryFn: () => api.get<{ bot: BotStatus }>("/admin/dashboard").then((d) => d.bot),
    refetchInterval: 30_000,
  });

  if (isLoading || !data) return null;

  return (
    <Link href="/admin/settings/bot">
      <Card
        className={cn(
          "ink-card-hover h-full",
          data.enabled ? "border-[hsl(var(--teal)/0.4)]" : "opacity-60",
        )}
      >
        <CardContent className="flex items-center gap-4 p-5">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={data.avatarUrl} alt="" className="h-12 w-12 rounded-full ring-2 ring-border" />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <Bot className="ink-text h-4 w-4" aria-hidden="true" />
              <p className="truncate font-semibold">{data.name}</p>
            </div>
            <div className="mt-1 flex items-center gap-3 text-xs">
              <span
                className={cn(
                  "inline-flex items-center gap-1",
                  data.enabled ? "teal-text" : "text-muted-foreground",
                )}
              >
                {data.enabled ? (
                  <CheckCircle2 className="h-3 w-3" />
                ) : (
                  <XCircle className="h-3 w-3" />
                )}
                {data.enabled ? t("active") : t("inactive")}
              </span>
              {data.autoReview && (
                <span className="text-muted-foreground">• {t("autoReviewShort")}</span>
              )}
              {data.autoMerge && (
                <span className="text-muted-foreground">• {t("autoMergeShort")}</span>
              )}
            </div>
          </div>
        </CardContent>
      </Card>
    </Link>
  );
}
