"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Plus, ShieldCheck, Trash2 } from "lucide-react";
import { useRouter } from "@/i18n/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { useToast } from "@/hooks/use-toast";
import { ApiClientError } from "@/lib/api-client";
import {
  CAPABILITIES,
  CAPABILITY_LABELS,
  type Capability,
  type WorkspaceSettings,
} from "@/config/collaboration";
import {
  useCreateCustomRole,
  useDeleteCustomRole,
  useTransferOwnership,
  useUpdateSettings,
  type MemberOverview,
} from "@/hooks/use-collaboration";

export interface WorkspaceSettingsPanelProps {
  workspaceId: string;
  overview: MemberOverview;
}

export function WorkspaceSettingsPanel({ workspaceId, overview }: WorkspaceSettingsPanelProps) {
  const t = useTranslations("collaboration");
  const tCommon = useTranslations("common");
  const tRoot = useTranslations();
  const toast = useToast();
  const router = useRouter();

  const [settings, setSettings] = useState<WorkspaceSettings>(overview.settings);
  const [roleName, setRoleName] = useState("");
  const [roleCaps, setRoleCaps] = useState<Set<Capability>>(new Set(["content.read"]));
  const [transferUserId, setTransferUserId] = useState("");
  const [transferOpen, setTransferOpen] = useState(false);
  const [deleteRoleId, setDeleteRoleId] = useState<string | null>(null);

  const updateSettings = useUpdateSettings(workspaceId);
  const createRole = useCreateCustomRole(workspaceId);
  const deleteRole = useDeleteCustomRole(workspaceId);
  const transfer = useTransferOwnership(workspaceId);

  const onError = (error: unknown) =>
    toast.error(
      tRoot("errors.generic"),
      error instanceof ApiClientError ? error.message : undefined,
    );

  const save = async () => {
    try {
      await updateSettings.mutateAsync(settings);
      toast.success(t("settingsSaved"));
    } catch (error) {
      onError(error);
    }
  };

  const toggleCap = (cap: Capability) => {
    setRoleCaps((previous) => {
      const next = new Set(previous);
      if (next.has(cap)) next.delete(cap);
      else next.add(cap);
      return next;
    });
  };

  const addRole = async () => {
    try {
      await createRole.mutateAsync({ name: roleName.trim(), permissions: Array.from(roleCaps) });
      toast.success(t("roleCreated"));
      setRoleName("");
      setRoleCaps(new Set(["content.read"]));
    } catch (error) {
      onError(error);
    }
  };

  const candidates = overview.members.filter((m) => m.builtinRole !== "OWNER");

  return (
    <div className="space-y-5">
      {/* Governance */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t("settings")}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <Select
            value={settings.membership.whoCanInvite}
            onValueChange={(value) =>
              setSettings((s) => ({
                ...s,
                membership: {
                  ...s.membership,
                  whoCanInvite: value as WorkspaceSettings["membership"]["whoCanInvite"],
                },
              }))
            }
          >
            <SelectTrigger label={t("whoCanInvite")}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {(["OWNER", "MANAGERS", "ALL_CONTRIBUTORS"] as const).map((value) => (
                <SelectItem key={value} value={value}>
                  {t(`whoCanInviteOptions.${value}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Switch
            label={t("allowJoinRequests")}
            description={t("allowJoinRequestsDesc")}
            checked={settings.membership.allowJoinRequests}
            onCheckedChange={(value) =>
              setSettings((s) => ({
                ...s,
                membership: { ...s.membership, allowJoinRequests: value },
              }))
            }
          />
          <Switch
            label={t("directEditing")}
            checked={settings.editing.directEditingEnabled}
            onCheckedChange={(value) =>
              setSettings((s) => ({ ...s, editing: { ...s.editing, directEditingEnabled: value } }))
            }
          />
          <Switch
            label={t("branchess")}
            checked={settings.editing.branchesEnabled}
            onCheckedChange={(value) =>
              setSettings((s) => ({ ...s, editing: { ...s.editing, branchesEnabled: value } }))
            }
          />
          <Switch
            label={t("mergeRequestsRequired")}
            checked={settings.editing.mergeRequestsRequired}
            onCheckedChange={(value) =>
              setSettings((s) => ({
                ...s,
                editing: { ...s.editing, mergeRequestsRequired: value },
              }))
            }
          />
          <Input
            label={t("approvalsRequired")}
            type="number"
            min="0"
            max="5"
            value={String(settings.review.approvalsRequired)}
            onChange={(event) =>
              setSettings((s) => ({
                ...s,
                review: {
                  ...s.review,
                  approvalsRequired: Math.min(5, Math.max(0, Number(event.target.value) || 0)),
                },
              }))
            }
          />
          <Switch
            label={t("allowSelfApproval")}
            checked={settings.review.allowSelfApproval}
            onCheckedChange={(value) =>
              setSettings((s) => ({ ...s, review: { ...s.review, allowSelfApproval: value } }))
            }
          />
          <Switch
            label={t("ownerApprovalRequired")}
            checked={settings.publication.ownerApprovalRequired}
            onCheckedChange={(value) =>
              setSettings((s) => ({
                ...s,
                publication: { ...s.publication, ownerApprovalRequired: value },
              }))
            }
          />
          <Switch
            label={t("allowEveryoneMention")}
            description={t("allowEveryoneMentionDesc")}
            checked={settings.discussions.allowEveryoneMention}
            onCheckedChange={(value) =>
              setSettings((s) => ({
                ...s,
                discussions: { ...s.discussions, allowEveryoneMention: value },
              }))
            }
          />
          <Switch
            label={t("showEditors")}
            checked={settings.attribution.showEditors}
            onCheckedChange={(value) =>
              setSettings((s) => ({ ...s, attribution: { ...s.attribution, showEditors: value } }))
            }
          />
          <Switch
            label={t("showResearchers")}
            checked={settings.attribution.showResearchers}
            onCheckedChange={(value) =>
              setSettings((s) => ({
                ...s,
                attribution: { ...s.attribution, showResearchers: value },
              }))
            }
          />
          <Switch
            label={t("showAcknowledgements")}
            checked={settings.attribution.showAcknowledgements}
            onCheckedChange={(value) =>
              setSettings((s) => ({
                ...s,
                attribution: { ...s.attribution, showAcknowledgements: value },
              }))
            }
          />
          <Input
            label={t("applicationApprovals")}
            type="number"
            min="1"
            max="5"
            value={String(settings.applicationReview.requiredApprovals)}
            onChange={(event) =>
              setSettings((s) => ({
                ...s,
                applicationReview: {
                  ...s.applicationReview,
                  requiredApprovals: Math.min(5, Math.max(1, Number(event.target.value) || 1)),
                },
              }))
            }
          />
          <Switch
            label={t("applicationOwnerApproval")}
            description={t("applicationOwnerApprovalHint")}
            checked={settings.applicationReview.ownerApprovalRequired}
            onCheckedChange={(value) =>
              setSettings((s) => ({
                ...s,
                applicationReview: { ...s.applicationReview, ownerApprovalRequired: value },
              }))
            }
          />
          <p className="text-[11px] text-muted-foreground">{t("enforcementNote")}</p>
          <Button onClick={() => void save()} loading={updateSettings.isPending}>
            {tCommon("save")}
          </Button>
        </CardContent>
      </Card>

      {/* Custom roles */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t("customRoles")}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {overview.customRoles.length > 0 && (
            <ul className="space-y-2">
              {overview.customRoles.map((role) => (
                <li key={role.id} className="flex items-center gap-2 rounded-lg border p-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium">{role.name}</p>
                    <p className="text-[11px] text-muted-foreground">
                      {role.permissions.length} {t("permissionsCount")}
                    </p>
                  </div>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8 text-destructive"
                    aria-label={t("deleteRole")}
                    onClick={() => setDeleteRoleId(role.id)}
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </Button>
                </li>
              ))}
            </ul>
          )}

          <Input
            label={t("customRoleName")}
            value={roleName}
            onChange={(event) => setRoleName(event.target.value)}
          />
          <div className="grid gap-1.5 sm:grid-cols-2">
            {CAPABILITIES.map((cap) => (
              <label
                key={cap}
                className="flex cursor-pointer items-center gap-2 rounded-md border px-2.5 py-1.5 text-xs"
              >
                <input
                  type="checkbox"
                  checked={roleCaps.has(cap)}
                  onChange={() => toggleCap(cap)}
                  className="h-3.5 w-3.5 accent-[hsl(var(--primary))]"
                />
                {t(`capabilities.${CAPABILITY_LABELS[cap]}`)}
              </label>
            ))}
          </div>
          <Button
            variant="outline"
            onClick={() => void addRole()}
            loading={createRole.isPending}
            disabled={!roleName.trim() || roleCaps.size === 0}
          >
            <Plus className="me-1.5 h-4 w-4" aria-hidden="true" />
            {t("createRole")}
          </Button>
        </CardContent>
      </Card>

      {/* Ownership transfer */}
      {overview.isOwner && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <ShieldCheck className="amber-text h-4 w-4" aria-hidden="true" />
              {t("transferOwnership")}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <p className="text-xs text-muted-foreground">{t("transferHint")}</p>
            <Select value={transferUserId} onValueChange={setTransferUserId}>
              <SelectTrigger label={t("selectMember")}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {candidates.map((member) => (
                  <SelectItem key={member.user.id} value={member.user.id}>
                    {member.user.name ?? member.user.username} (@{member.user.username})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button
              variant="outline"
              disabled={!transferUserId}
              onClick={() => setTransferOpen(true)}
            >
              {t("transfer")}
            </Button>
            {overview.isOwner && <Badge variant="outline">{t("youAreOwner")}</Badge>}
          </CardContent>
        </Card>
      )}

      <ConfirmDialog
        open={transferOpen}
        onOpenChange={setTransferOpen}
        title={t("transferTitle")}
        description={t("transferDesc")}
        confirmLabel={t("transfer")}
        destructive
        onConfirm={async () => {
          try {
            await transfer.mutateAsync(transferUserId);
            toast.success(t("transferred"));
            setTransferOpen(false);
            router.refresh();
          } catch (error) {
            onError(error);
          }
        }}
      />

      <ConfirmDialog
        open={deleteRoleId !== null}
        onOpenChange={(open) => !open && setDeleteRoleId(null)}
        title={t("deleteRole")}
        description={t("deleteRoleDesc")}
        confirmLabel={tCommon("delete")}
        destructive
        onConfirm={async () => {
          if (deleteRoleId) {
            await deleteRole.mutateAsync(deleteRoleId).catch(onError);
            setDeleteRoleId(null);
          }
        }}
      />
    </div>
  );
}
