"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Copy, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { ApiClientError } from "@/lib/api-client";
import { ASSIGNABLE_ROLES, type AssignableRole } from "@/config/collaboration";
import { useInviteMember } from "@/hooks/use-collaboration";

export interface InviteDialogProps {
  workspaceId: string;
  open: boolean;
  onOpenChange(open: boolean): void;
}

export function InviteDialog({ workspaceId, open, onOpenChange }: InviteDialogProps) {
  const t = useTranslations("collaboration");
  const tCommon = useTranslations("common");
  const tRoot = useTranslations();
  const locale = useLocale();
  const toast = useToast();

  const [mode, setMode] = useState<"username" | "email">("username");
  const [target, setTarget] = useState("");
  const [role, setRole] = useState<AssignableRole>("WRITER");
  const [message, setMessage] = useState("");
  const [inviteLink, setInviteLink] = useState<string | null>(null);

  const invite = useInviteMember(workspaceId);

  const submit = async () => {
    try {
      const result = await invite.mutateAsync({
        ...(mode === "username"
          ? { username: target.trim().toLowerCase() }
          : { email: target.trim() }),
        role,
        message: message.trim() || undefined,
      });
      setInviteLink(`${window.location.origin}/${locale}${result.invitePath}`);
      toast.success(t("inviteSent"));
      setTarget("");
      setMessage("");
    } catch (error) {
      toast.error(
        tRoot("errors.generic"),
        error instanceof ApiClientError ? error.message : undefined,
      );
    }
  };

  const copyLink = async () => {
    if (!inviteLink) return;
    try {
      await navigator.clipboard.writeText(inviteLink);
      toast.success(t("linkCopied"));
    } catch {
      toast.error(tRoot("errors.generic"));
    }
  };

  const close = (next: boolean) => {
    if (!next) setInviteLink(null);
    onOpenChange(next);
  };

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{t("inviteMember")}</DialogTitle>
        </DialogHeader>

        {inviteLink ? (
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">{t("shareLinkHint")}</p>
            <div className="flex gap-2">
              <Input readOnly value={inviteLink} aria-label={t("inviteLink")} className="text-xs" />
              <Button
                variant="outline"
                size="icon"
                onClick={() => void copyLink()}
                aria-label={t("copyLink")}
              >
                <Copy className="h-4 w-4" aria-hidden="true" />
              </Button>
            </div>
            <DialogFooter>
              <Button onClick={() => close(false)}>{tCommon("close")}</Button>
            </DialogFooter>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex gap-2">
              {(["username", "email"] as const).map((value) => (
                <Button
                  key={value}
                  size="sm"
                  variant={mode === value ? "default" : "outline"}
                  onClick={() => setMode(value)}
                >
                  {value === "username" ? t("byUsername") : t("byEmail")}
                </Button>
              ))}
            </div>

            <Input
              label={mode === "username" ? t("username") : t("email")}
              value={target}
              onChange={(event) => setTarget(event.target.value)}
              placeholder={mode === "username" ? "username" : "name@example.com"}
              dir="ltr"
            />

            <Select value={role} onValueChange={(value) => setRole(value as AssignableRole)}>
              <SelectTrigger label={t("role")}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {ASSIGNABLE_ROLES.map((value) => (
                  <SelectItem key={value} value={value}>
                    {t(`roles.${value}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Textarea
              label={t("message")}
              hint={t("optional")}
              rows={3}
              value={message}
              onChange={(event) => setMessage(event.target.value)}
            />

            <DialogFooter>
              <Button variant="outline" onClick={() => close(false)}>
                {tCommon("cancel")}
              </Button>
              <Button
                onClick={() => void submit()}
                loading={invite.isPending}
                disabled={!target.trim()}
              >
                <UserPlus className="me-1.5 h-4 w-4" aria-hidden="true" />
                {t("sendInvite")}
              </Button>
            </DialogFooter>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
