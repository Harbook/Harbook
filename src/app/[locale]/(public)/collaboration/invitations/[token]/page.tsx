"use client";

import { useState } from "react";
import { useParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { Check, Mail, X } from "lucide-react";
import { Link, usePathname, useRouter } from "@/i18n/navigation";
import { useAuth } from "@/hooks/use-auth";
import { useToast } from "@/hooks/use-toast";
import { ApiClientError } from "@/lib/api-client";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Spinner } from "@/components/ui/spinner";
import { useRespondInvitation } from "@/hooks/use-collaboration";

export default function InvitationTokenPage() {
  const { token } = useParams<{ token: string }>();
  const t = useTranslations("collaboration");
  const tCommon = useTranslations("common");
  const tRoot = useTranslations();
  const toast = useToast();
  const router = useRouter();
  const pathname = usePathname();
  const { user, status } = useAuth();
  const respond = useRespondInvitation();
  const [error, setError] = useState<string | null>(null);

  if (status === "loading") {
    return (
      <div className="flex justify-center py-32">
        <Spinner size="lg" />
      </div>
    );
  }

  const answer = async (accept: boolean) => {
    setError(null);
    try {
      const result = await respond.mutateAsync({ token, accept });
      toast.success(accept ? t("accepted") : t("declined"));
      router.push(accept ? `/collaboration/${result.workspaceId}` : "/collaboration");
    } catch (caught) {
      const message = caught instanceof ApiClientError ? caught.message : tRoot("errors.generic");
      setError(message);
      toast.error(tRoot("errors.generic"), message);
    }
  };

  return (
    <div className="mx-auto max-w-md px-4 py-20">
      <Card className="ink-card grain">
        <CardContent className="space-y-5 p-8 text-center">
          <span className="aurora mx-auto flex h-16 w-16 items-center justify-center rounded-2xl">
            <Mail className="ink-text h-7 w-7" aria-hidden="true" />
          </span>
          <h1 className="text-xl font-bold tracking-tight">{t("invitationPage.title")}</h1>
          <p className="text-sm leading-7 text-muted-foreground">{t("invitationPage.desc")}</p>

          {error && (
            <p
              role="alert"
              className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive"
            >
              {error}
            </p>
          )}

          {user ? (
            <div className="flex flex-col gap-2 sm:flex-row">
              <Button
                className="flex-1"
                onClick={() => void answer(true)}
                loading={respond.isPending && respond.variables?.accept === true}
              >
                <Check className="me-1.5 h-4 w-4" aria-hidden="true" />
                {t("accept")}
              </Button>
              <Button
                variant="outline"
                className="flex-1"
                onClick={() => void answer(false)}
                disabled={respond.isPending}
              >
                <X className="me-1.5 h-4 w-4" aria-hidden="true" />
                {t("decline")}
              </Button>
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              <Button asChild>
                <Link href={`/login?next=${encodeURIComponent(pathname)}`}>{tCommon("login")}</Link>
              </Button>
              <Button asChild variant="outline">
                <Link href={`/register?next=${encodeURIComponent(pathname)}`}>
                  {t("navRegister")}
                </Link>
              </Button>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
