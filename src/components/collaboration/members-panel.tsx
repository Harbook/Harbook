"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Crown, LogOut, Trash2, UserPlus, X } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { useToast } from "@/hooks/use-toast";
import { ApiClientError } from "@/lib/api-client";
import { formatDate } from "@/lib/format";
import { ASSIGNABLE_ROLES, type AssignableRole, type Capability } from "@/config/collaboration";
import {
  useChangeMemberRole,
  useLeaveWorkspace,
  useRemoveMember,
  useRevokeInvitation,
  useWorkspaceInvitations,
  type MemberOverview,
  type MemberRow,
} from "@/hooks/use-collaboration";
import { InviteDialog } from "./invite-dialog";
import { useRouter } from "@/i18n/navigation";

export interface MembersPanelProps {
  workspaceId: string;
  overview: MemberOverview;
}

export function MembersPanel({ workspaceId, overview }: MembersPanelProps) {
  const t = useTranslations("collaboration");
  //   const tCommon = useTranslations("common");
  const tRoot = useTranslations();
  const locale = useLocale();
  const toast = useToast();
  const router = useRouter();

  const caps = new Set<Capability>(overview.capabilities);
  const canManage = caps.has("members.manage");
  const canInvite = caps.has("members.invite");

  const [inviteOpen, setInviteOpen] = useState(false);
  const [removeTarget, setRemoveTarget] = useState<MemberRow | null>(null);
  const [leaveOpen, setLeaveOpen] = useState(false);

  const invitations = useWorkspaceInvitations(workspaceId, canInvite || canManage);
  const changeRole = useChangeMemberRole(workspaceId);
  const removeMember = useRemoveMember(workspaceId);
  const revoke = useRevokeInvitation(workspaceId);
  const leave = useLeaveWorkspace(workspaceId);

  const onError = (error: unknown) =>
    toast.error(
      tRoot("errors.generic"),
      error instanceof ApiClientError ? error.message : undefined,
    );

  const roleValue = (member: MemberRow) =>
    member.customRole ? `custom:${member.customRole.id}` : member.builtinRole;

  const onRoleChange = (member: MemberRow, value: string) => {
    changeRole.mutate(
      value.startsWith("custom:")
        ? { memberId: member.id, customRoleId: value.slice(7) }
        : { memberId: member.id, role: value as AssignableRole },
      { onError },
    );
  };

  const confirmLeave = async () => {
    try {
      await leave.mutateAsync();
      toast.success(t("left"));
      router.push("/collaboration");
    } catch (error) {
      onError(error);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold tracking-tight">
          {t("members")}{" "}
          <span className="text-sm tabular-nums text-muted-foreground">
            ({overview.members.length})
          </span>
        </h2>
        <div className="flex gap-2">
          {!overview.isOwner && (
            <Button variant="outline" size="sm" onClick={() => setLeaveOpen(true)}>
              <LogOut className="me-1.5 h-3.5 w-3.5" aria-hidden="true" />
              {t("leave")}
            </Button>
          )}
          {canInvite && (
            <Button size="sm" onClick={() => setInviteOpen(true)}>
              <UserPlus className="me-1.5 h-3.5 w-3.5" aria-hidden="true" />
              {t("inviteMember")}
            </Button>
          )}
        </div>
      </div>

      <ul className="space-y-2">
        {overview.members.map((member) => {
          const isOwnerRow = member.builtinRole === "OWNER";
          return (
            <li key={member.id}>
              <Card>
                <CardContent className="flex flex-wrap items-center gap-3 p-4">
                  <Link href={`/authors/${member.user.username}`} className="shrink-0">
                    <Avatar
                      src={member.user.avatarUrl}
                      name={member.user.name ?? member.user.username}
                      size="md"
                    />
                  </Link>
                  <div className="min-w-0 flex-1">
                    <Link
                      href={`/authors/${member.user.username}`}
                      className="block truncate text-sm font-medium hover:text-primary"
                    >
                      {member.user.name ?? member.user.username}
                    </Link>
                    <p className="truncate text-xs text-muted-foreground">
                      @{member.user.username} · {t("joined")} {formatDate(member.joinedAt, locale)}
                    </p>
                  </div>

                  {isOwnerRow ? (
                    <Badge className="gap-1 bg-[hsl(var(--amber))] text-[hsl(var(--warning-foreground))]">
                      <Crown className="h-3 w-3" aria-hidden="true" />
                      {t("roles.OWNER")}
                    </Badge>
                  ) : canManage ? (
                    <Select
                      value={roleValue(member)}
                      onValueChange={(value) => onRoleChange(member, value)}
                    >
                      <SelectTrigger aria-label={t("role")} className="h-9 w-[180px]">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {ASSIGNABLE_ROLES.map((role) => (
                          <SelectItem key={role} value={role}>
                            {t(`roles.${role}`)}
                          </SelectItem>
                        ))}
                        {overview.customRoles.map((role) => (
                          <SelectItem key={role.id} value={`custom:${role.id}`}>
                            {role.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  ) : (
                    <Badge variant="secondary">
                      {member.customRole?.name ?? t(`roles.${member.builtinRole}`)}
                    </Badge>
                  )}

                  {canManage && !isOwnerRow && (
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8 text-destructive"
                      aria-label={t("remove")}
                      onClick={() => setRemoveTarget(member)}
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </Button>
                  )}
                </CardContent>
              </Card>
            </li>
          );
        })}
      </ul>

      {(canInvite || canManage) && (invitations.data?.length ?? 0) > 0 && (
        <div className="space-y-2">
          <h3 className="text-sm font-semibold text-muted-foreground">{t("pendingInvitations")}</h3>
          <ul className="space-y-2">
            {(invitations.data ?? []).map((invitation) => (
              <li
                key={invitation.id}
                className="flex flex-wrap items-center gap-3 rounded-lg border border-dashed p-3"
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">
                    {invitation.invitee?.name ??
                      invitation.invitee?.username ??
                      invitation.email ??
                      "—"}
                  </p>
                  <p className="text-[11px] text-muted-foreground">
                    {t(`roles.${invitation.role}`)} · {t("expires")}{" "}
                    {formatDate(invitation.expiresAt, locale)}
                  </p>
                </div>
                <Badge variant="outline">{t("pending")}</Badge>
                {canManage && (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="text-destructive"
                    onClick={() => revoke.mutate(invitation.id, { onError })}
                    loading={revoke.isPending && revoke.variables === invitation.id}
                  >
                    <X className="me-1 h-3.5 w-3.5" aria-hidden="true" />
                    {t("revoke")}
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      <InviteDialog workspaceId={workspaceId} open={inviteOpen} onOpenChange={setInviteOpen} />

      <ConfirmDialog
        open={removeTarget !== null}
        onOpenChange={(open) => !open && setRemoveTarget(null)}
        title={t("removeMemberTitle")}
        description={removeTarget?.user.name ?? removeTarget?.user.username}
        confirmLabel={t("remove")}
        destructive
        onConfirm={async () => {
          if (removeTarget) {
            await removeMember.mutateAsync(removeTarget.id).catch(onError);
            setRemoveTarget(null);
          }
        }}
      />

      <ConfirmDialog
        open={leaveOpen}
        onOpenChange={setLeaveOpen}
        title={t("leaveTitle")}
        description={t("leaveDesc")}
        confirmLabel={t("leave")}
        destructive
        onConfirm={confirmLeave}
      />
    </div>
  );
}
