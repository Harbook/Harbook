"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Plus, Sparkles, Trash2 } from "lucide-react";
import { ApiClientError } from "@/lib/api-client";
import { useToast } from "@/hooks/use-toast";
import { EmptyState } from "@/components/shared/empty-state";
import { LoadingState } from "@/components/shared/loading-state";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Avatar } from "@/components/ui/avatar";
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
import { CREDIT_KINDS, type CreditKindValue } from "@/config/collaboration";
import type { MemberOverview } from "@/hooks/use-collaboration";
import {
  useCreateCredit,
  useCredits,
  useDeleteCredit,
  useSuggestCredits,
  useUpdateCredit,
} from "@/hooks/use-collaboration-attribution";

export interface CreditsPanelProps {
  workspaceId: string;
  overview: MemberOverview;
}

export function CreditsPanel({ workspaceId, overview }: CreditsPanelProps) {
  const t = useTranslations("collaboration.credits");
  const tCommon = useTranslations("common");
  const tRoot = useTranslations();
  const toast = useToast();

  const credits = useCredits(workspaceId);
  const create = useCreateCredit(workspaceId);
  const update = useUpdateCredit(workspaceId);
  const remove = useDeleteCredit(workspaceId);
  const suggest = useSuggestCredits(workspaceId);

  const [open, setOpen] = useState(false);
  const [memberId, setMemberId] = useState("none");
  const [displayName, setDisplayName] = useState("");
  const [kind, setKind] = useState<CreditKindValue>("CO_AUTHOR");
  const [note, setNote] = useState("");

  const canManage = credits.data?.canManage ?? false;

  const onError = (error: unknown) =>
    toast.error(
      tRoot("errors.generic"),
      error instanceof ApiClientError ? error.message : undefined,
    );

  const submit = async () => {
    try {
      await create.mutateAsync({
        ...(memberId === "none" ? { displayName: displayName.trim() } : { userId: memberId }),
        kind,
        note: note.trim() || undefined,
      });
      toast.success(t("added"));
      setOpen(false);
      setDisplayName("");
      setNote("");
      setMemberId("none");
    } catch (error) {
      onError(error);
    }
  };

  const runSuggest = async () => {
    try {
      const result = await suggest.mutateAsync();
      toast.success(t("suggested", { count: result.created }));
    } catch (error) {
      onError(error);
    }
  };

  if (credits.isLoading) return <LoadingState />;
  const items = credits.data?.credits ?? [];

  return (
    <Card>
      <CardContent className="space-y-4 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold">{t("title")}</h2>
          {canManage && (
            <div className="flex gap-2">
              <Button
                size="sm"
                variant="outline"
                onClick={() => void runSuggest()}
                loading={suggest.isPending}
              >
                <Sparkles className="me-1.5 h-3.5 w-3.5" aria-hidden="true" />
                {t("suggest")}
              </Button>
              <Button size="sm" onClick={() => setOpen(true)}>
                <Plus className="me-1.5 h-3.5 w-3.5" aria-hidden="true" />
                {t("add")}
              </Button>
            </div>
          )}
        </div>

        <p className="text-[11px] leading-6 text-muted-foreground">{t("hint")}</p>

        {items.length === 0 ? (
          <EmptyState icon={Sparkles} title={t("empty")} description={t("emptyDesc")} />
        ) : (
          <ul className="space-y-2">
            {items.map((credit) => (
              <li
                key={credit.id}
                className="flex flex-wrap items-center gap-2 rounded-lg border p-3"
              >
                <Avatar
                  src={credit.user?.avatarUrl ?? null}
                  name={credit.displayName ?? "—"}
                  size="xs"
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-medium">{credit.displayName}</p>
                  <p className="truncate text-[11px] text-muted-foreground">
                    {t(`kind.${credit.kind}`)}
                    {credit.chapter && ` · ${credit.chapter.title}`}
                  </p>
                </div>
                {canManage ? (
                  <Switch
                    label={t("public")}
                    checked={credit.isPublic}
                    onCheckedChange={(value) =>
                      update.mutate({ creditId: credit.id, isPublic: value }, { onError })
                    }
                  />
                ) : (
                  <Badge
                    variant={credit.isPublic ? "success" : "secondary"}
                    className="text-[10px]"
                  >
                    {credit.isPublic ? t("public") : t("private")}
                  </Badge>
                )}
                {canManage && (
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-7 text-destructive"
                    onClick={() => remove.mutate(credit.id, { onError })}
                    aria-label={tCommon("delete")}
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}

        <Dialog open={open} onOpenChange={setOpen}>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle>{t("add")}</DialogTitle>
            </DialogHeader>
            <Select value={memberId} onValueChange={setMemberId}>
              <SelectTrigger label={t("member")}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">{t("externalName")}</SelectItem>
                {overview.members.map((member) => (
                  <SelectItem key={member.user.id} value={member.user.id}>
                    {member.user.name ?? member.user.username}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {memberId === "none" && (
              <Input
                label={t("displayName")}
                value={displayName}
                onChange={(event) => setDisplayName(event.target.value)}
              />
            )}
            <Select value={kind} onValueChange={(value) => setKind(value as CreditKindValue)}>
              <SelectTrigger label={t("kindLabel")}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {CREDIT_KINDS.map((value) => (
                  <SelectItem key={value} value={value}>
                    {t(`kind.${value}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Input
              label={t("note")}
              value={note}
              onChange={(event) => setNote(event.target.value)}
            />
            <DialogFooter>
              <Button variant="outline" onClick={() => setOpen(false)}>
                {tCommon("cancel")}
              </Button>
              <Button
                onClick={() => void submit()}
                loading={create.isPending}
                disabled={memberId === "none" && !displayName.trim()}
              >
                {tCommon("save")}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </CardContent>
    </Card>
  );
}
