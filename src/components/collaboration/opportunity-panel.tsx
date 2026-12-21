"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Megaphone, Plus, Trash2 } from "lucide-react";
import { ApiClientError } from "@/lib/api-client";
import { useToast } from "@/hooks/use-toast";
import { EmptyState } from "@/components/shared/empty-state";
import { LoadingState } from "@/components/shared/loading-state";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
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
import {
  ASSIGNABLE_ROLES,
  OPPORTUNITY_STATUSES,
  type AssignableRole,
  type Capability,
  type OpportunityStatusValue,
} from "@/config/collaboration";
import type { MemberOverview } from "@/hooks/use-collaboration";
import { useWorkspaceChapters } from "@/hooks/use-collaboration-content";
import {
  useCreateOpportunityRole,
  useDeleteOpportunityRole,
  useOpportunityStatus,
  useUpdateOpportunityRole,
  useUpsertOpportunity,
  useWorkspaceOpportunity,
} from "@/hooks/use-collaboration-opportunities";

export interface OpportunityPanelProps {
  workspaceId: string;
  overview: MemberOverview;
}

export function OpportunityPanel({ workspaceId, overview }: OpportunityPanelProps) {
  const t = useTranslations("collaboration.opportunities");
  const tCommon = useTranslations("common");
  const tRoot = useTranslations();
  const toast = useToast();

  const caps = new Set<Capability>(overview.capabilities);
  const canManage = caps.has("opportunity.manage");
  const isBook = overview.workspace.targetType === "BOOK";

  const managed = useWorkspaceOpportunity(workspaceId);
  const chapters = useWorkspaceChapters(workspaceId, isBook && canManage);
  const upsert = useUpsertOpportunity(workspaceId);
  const setStatus = useOpportunityStatus(workspaceId);
  const createRole = useCreateOpportunityRole(workspaceId);
  const updateRole = useUpdateOpportunityRole(workspaceId);
  const deleteRole = useDeleteOpportunityRole(workspaceId);

  const [form, setForm] = useState({
    title: "",
    summary: "",
    description: "",
    instructions: "",
    skills: "",
    isPublic: false,
    acceptingApplications: false,
    deadline: "",
    maxContributors: "",
  });
  const [roleOpen, setRoleOpen] = useState(false);
  const [roleForm, setRoleForm] = useState({
    title: "",
    description: "",
    grantedRole: "WRITER" as AssignableRole,
    chapterId: "none",
    expectedContribution: "",
    skills: "",
    slots: "1",
  });

  const opportunity = managed.data?.opportunity ?? null;

  useEffect(() => {
    if (!opportunity) {
      setForm((previous) => ({
        ...previous,
        title: previous.title || (overview.content?.title ?? ""),
      }));
      return;
    }
    setForm({
      title: opportunity.title,
      summary: opportunity.summary,
      description: opportunity.description ?? "",
      instructions: opportunity.instructions ?? "",
      skills: opportunity.skills.join(", "),
      isPublic: opportunity.isPublic,
      acceptingApplications: opportunity.acceptingApplications,
      deadline: opportunity.deadline ? opportunity.deadline.slice(0, 16) : "",
      maxContributors: opportunity.maxContributors ? String(opportunity.maxContributors) : "",
    });
  }, [opportunity, overview.content?.title]);

  const onError = (error: unknown) =>
    toast.error(
      tRoot("errors.generic"),
      error instanceof ApiClientError ? error.message : undefined,
    );

  const splitSkills = (value: string) =>
    value
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean)
      .slice(0, 12);

  const save = async () => {
    try {
      await upsert.mutateAsync({
        title: form.title.trim(),
        summary: form.summary.trim(),
        description: form.description.trim() || null,
        instructions: form.instructions.trim() || null,
        isPublic: form.isPublic,
        acceptingApplications: form.acceptingApplications,
        deadline: form.deadline ? new Date(form.deadline).toISOString() : null,
        maxContributors: form.maxContributors ? Number(form.maxContributors) : null,
        skills: splitSkills(form.skills),
      });
      toast.success(t("saved"));
    } catch (error) {
      onError(error);
    }
  };

  const addRole = async () => {
    try {
      await createRole.mutateAsync({
        title: roleForm.title.trim(),
        description: roleForm.description.trim() || null,
        grantedRole: roleForm.grantedRole,
        chapterId: roleForm.chapterId === "none" ? null : roleForm.chapterId,
        expectedContribution: roleForm.expectedContribution.trim() || null,
        skills: splitSkills(roleForm.skills),
        slots: Number(roleForm.slots) || 1,
      });
      toast.success(t("roleAdded"));
      setRoleOpen(false);
      setRoleForm({
        title: "",
        description: "",
        grantedRole: "WRITER",
        chapterId: "none",
        expectedContribution: "",
        skills: "",
        slots: "1",
      });
    } catch (error) {
      onError(error);
    }
  };

  if (managed.isLoading) return <LoadingState />;

  return (
    <div className="space-y-4">
      <Card>
        <CardContent className="space-y-4 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-sm font-semibold">
              <Megaphone className="teal-text h-4 w-4" aria-hidden="true" />
              {t("manageTitle")}
            </h2>
            {opportunity && (
              <Badge variant={opportunity.status === "OPEN" ? "success" : "secondary"}>
                {t(`status.${opportunity.status}`)}
              </Badge>
            )}
          </div>
          <p className="text-xs leading-6 text-muted-foreground">{t("manageHint")}</p>

          {!canManage ? (
            <p className="text-xs text-muted-foreground">{t("ownerOnly")}</p>
          ) : (
            <>
              <Input
                label={t("fieldTitle")}
                value={form.title}
                onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
              />
              <Textarea
                label={t("fieldSummary")}
                rows={2}
                value={form.summary}
                onChange={(e) => setForm((f) => ({ ...f, summary: e.target.value }))}
              />
              <Textarea
                label={t("fieldDescription")}
                rows={4}
                value={form.description}
                onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
              />
              <Input
                label={t("fieldSkills")}
                hint={t("commaSeparated")}
                value={form.skills}
                onChange={(e) => setForm((f) => ({ ...f, skills: e.target.value }))}
              />
              <Textarea
                label={t("fieldInstructions")}
                rows={2}
                value={form.instructions}
                onChange={(e) => setForm((f) => ({ ...f, instructions: e.target.value }))}
              />
              <Input
                label={t("fieldDeadline")}
                type="datetime-local"
                value={form.deadline}
                onChange={(e) => setForm((f) => ({ ...f, deadline: e.target.value }))}
              />
              <Input
                label={t("fieldCapacity")}
                type="number"
                min="1"
                value={form.maxContributors}
                onChange={(e) => setForm((f) => ({ ...f, maxContributors: e.target.value }))}
              />
              <Switch
                label={t("fieldPublic")}
                description={t("fieldPublicHint")}
                checked={form.isPublic}
                onCheckedChange={(value) => setForm((f) => ({ ...f, isPublic: value }))}
              />
              <Switch
                label={t("fieldAccepting")}
                description={t("fieldAcceptingHint")}
                checked={form.acceptingApplications}
                onCheckedChange={(value) =>
                  setForm((f) => ({ ...f, acceptingApplications: value }))
                }
              />
              <Button
                onClick={() => void save()}
                loading={upsert.isPending}
                disabled={form.title.trim().length < 3 || form.summary.trim().length < 10}
              >
                {tCommon("save")}
              </Button>

              {opportunity && (
                <div className="flex flex-wrap gap-2 border-t pt-3">
                  {OPPORTUNITY_STATUSES.map((status) => (
                    <Button
                      key={status}
                      size="sm"
                      variant={opportunity.status === status ? "default" : "outline"}
                      onClick={() =>
                        setStatus.mutate(status as OpportunityStatusValue, { onError })
                      }
                      loading={setStatus.isPending}
                    >
                      {t(`status.${status}`)}
                    </Button>
                  ))}
                </div>
              )}
            </>
          )}
        </CardContent>
      </Card>

      {opportunity && (
        <Card>
          <CardContent className="space-y-3 p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold">{t("openRoles")}</h3>
              {canManage && (
                <Button size="sm" variant="outline" onClick={() => setRoleOpen(true)}>
                  <Plus className="me-1.5 h-3.5 w-3.5" aria-hidden="true" />
                  {t("addRole")}
                </Button>
              )}
            </div>
            {opportunity.roles.length === 0 ? (
              <EmptyState icon={Megaphone} title={t("noRoles")} description={t("noRolesDesc")} />
            ) : (
              <ul className="space-y-2">
                {opportunity.roles.map((role) => (
                  <li
                    key={role.id}
                    className="flex flex-wrap items-center gap-3 rounded-lg border p-3"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{role.title}</p>
                      <p className="truncate text-[11px] text-muted-foreground">
                        {t(`granted.${role.grantedRole}`)}
                        {role.chapter && ` · ${role.chapter.title}`}
                        {` · ${role.filledCount}/${role.slots}`}
                      </p>
                    </div>
                    {canManage && (
                      <>
                        <Switch
                          label={t("roleOpen")}
                          checked={role.isOpen}
                          onCheckedChange={(value) =>
                            updateRole.mutate({ roleId: role.id, isOpen: value }, { onError })
                          }
                        />
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-7 text-destructive"
                          aria-label={tCommon("delete")}
                          onClick={() => deleteRole.mutate(role.id, { onError })}
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </Button>
                      </>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      )}

      <Dialog open={roleOpen} onOpenChange={setRoleOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{t("addRole")}</DialogTitle>
          </DialogHeader>
          <Input
            label={t("roleTitle")}
            value={roleForm.title}
            onChange={(e) => setRoleForm((f) => ({ ...f, title: e.target.value }))}
          />
          <Select
            value={roleForm.grantedRole}
            onValueChange={(value) =>
              setRoleForm((f) => ({ ...f, grantedRole: value as AssignableRole }))
            }
          >
            <SelectTrigger label={t("grantedRole")}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {ASSIGNABLE_ROLES.map((role) => (
                <SelectItem key={role} value={role}>
                  {t(`granted.${role}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {isBook && (
            <Select
              value={roleForm.chapterId}
              onValueChange={(value) => setRoleForm((f) => ({ ...f, chapterId: value }))}
            >
              <SelectTrigger label={t("roleChapter")}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">{t("wholeProject")}</SelectItem>
                {(chapters.data ?? []).map((chapter) => (
                  <SelectItem key={chapter.id} value={chapter.id}>
                    {chapter.title}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          <Textarea
            label={t("roleDescription")}
            rows={2}
            value={roleForm.description}
            onChange={(e) => setRoleForm((f) => ({ ...f, description: e.target.value }))}
          />
          <Textarea
            label={t("expectedContribution")}
            rows={2}
            value={roleForm.expectedContribution}
            onChange={(e) => setRoleForm((f) => ({ ...f, expectedContribution: e.target.value }))}
          />
          <Input
            label={t("fieldSkills")}
            value={roleForm.skills}
            onChange={(e) => setRoleForm((f) => ({ ...f, skills: e.target.value }))}
          />
          <Input
            label={t("slots")}
            type="number"
            min="1"
            value={roleForm.slots}
            onChange={(e) => setRoleForm((f) => ({ ...f, slots: e.target.value }))}
          />
          <DialogFooter>
            <Button variant="outline" onClick={() => setRoleOpen(false)}>
              {tCommon("cancel")}
            </Button>
            <Button
              onClick={() => void addRole()}
              loading={createRole.isPending}
              disabled={roleForm.title.trim().length < 2}
            >
              {tCommon("create")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
