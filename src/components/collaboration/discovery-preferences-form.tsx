"use client";

import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { Save, Sparkles } from "lucide-react";
import { api, ApiClientError } from "@/lib/api-client";
import { useToast } from "@/hooks/use-toast";
import { LoadingState } from "@/components/shared/loading-state";
import { ErrorState } from "@/components/shared/error-state";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  ASSIGNABLE_ROLES,
  COLLABORATION_FEED_FREQUENCIES,
  COLLABORATION_PROJECT_TYPES,
  type AssignableRole,
  type CollaborationFeedFrequencyValue,
  type CollaborationProjectTypeValue,
} from "@/config/collaboration";
import {
  useCollaborationPreferences,
  useUpdateCollaborationPreferences,
  type CollaborationPreferences,
} from "@/hooks/use-collaboration-discovery";

interface CategoryOption {
  id: string;
  slug: string;
  name: string;
}

export function DiscoveryPreferencesForm() {
  const t = useTranslations("collaboration.discovery");
  const tCommon = useTranslations("common");
  const tRoot = useTranslations();
  const toast = useToast();
  const queryClient = useQueryClient();

  const preferences = useCollaborationPreferences();
  const update = useUpdateCollaborationPreferences();
  const [form, setForm] = useState<CollaborationPreferences | null>(null);
  const [skillDraft, setSkillDraft] = useState("");

  const categories = useQuery({
    queryKey: ["categories", "active"],
    queryFn: async () => {
      const data = await api.get<{ categories?: CategoryOption[] } | CategoryOption[]>(
        "/categories",
      );
      return Array.isArray(data) ? data : (data.categories ?? []);
    },
    staleTime: 5 * 60_000,
  });

  useEffect(() => {
    if (preferences.data && !form) {
      setForm(preferences.data);
      setSkillDraft(preferences.data.skills.join(", "));
    }
  }, [preferences.data, form]);

  const onError = (error: unknown) =>
    toast.error(
      tRoot("errors.generic"),
      error instanceof ApiClientError ? error.message : undefined,
    );

  if (preferences.isLoading || !form) return <LoadingState />;
  if (preferences.isError) return <ErrorState onRetry={() => void preferences.refetch()} />;

  const toggleRole = (role: AssignableRole) => {
    setForm((previous) => {
      if (!previous) return previous;
      const has = previous.preferredRoles.includes(role);
      return {
        ...previous,
        preferredRoles: has
          ? previous.preferredRoles.filter((value) => value !== role)
          : [...previous.preferredRoles, role],
      };
    });
  };

  const toggleCategory = (id: string) => {
    setForm((previous) => {
      if (!previous) return previous;
      const has = previous.preferredCategoryIds.includes(id);
      return {
        ...previous,
        preferredCategoryIds: has
          ? previous.preferredCategoryIds.filter((value) => value !== id)
          : [...previous.preferredCategoryIds, id].slice(0, 20),
      };
    });
  };

  const toggleProjectType = (value: CollaborationProjectTypeValue) => {
    setForm((previous) => {
      if (!previous) return previous;
      const has = previous.projectTypes.includes(value);
      return {
        ...previous,
        projectTypes: has
          ? previous.projectTypes.filter((item) => item !== value)
          : [...previous.projectTypes, value],
      };
    });
  };

  const save = async () => {
    try {
      await update.mutateAsync({
        isEnabled: form.isEnabled,
        preferredRoles: form.preferredRoles as AssignableRole[],
        preferredCategoryIds: form.preferredCategoryIds,
        skills: skillDraft
          .split(",")
          .map((value) => value.trim())
          .filter(Boolean)
          .slice(0, 20),
        projectTypes: form.projectTypes as CollaborationProjectTypeValue[],
        feedFrequency: form.feedFrequency,
        allowInvitations: form.allowInvitations,
        showInSuggestions: form.showInSuggestions,
        notifyOnMatch: form.notifyOnMatch,
      });
      void queryClient.invalidateQueries({ queryKey: ["collaboration", "suggested-contributors"] });
      toast.success(t("saved"));
    } catch (error) {
      onError(error);
    }
  };

  return (
    <div className="space-y-4">
      <Card className="ink-card grain overflow-hidden">
        <div className="h-1.5 bg-gradient-to-r from-[hsl(var(--teal))] via-[hsl(var(--ink))] to-[hsl(var(--amber))]" />
        <CardContent className="space-y-4 p-6">
          <h2 className="flex items-center gap-2 text-sm font-semibold">
            <Sparkles className="teal-text h-4 w-4" aria-hidden="true" />
            {t("title")}
          </h2>
          <p className="text-xs leading-6 text-muted-foreground">{t("hint")}</p>

          <Switch
            label={t("enabled")}
            description={t("enabledDesc")}
            checked={form.isEnabled}
            onCheckedChange={(value) =>
              setForm((previous) => (previous ? { ...previous, isEnabled: value } : previous))
            }
          />

          <Select
            value={form.feedFrequency}
            onValueChange={(value) =>
              setForm((previous) =>
                previous
                  ? { ...previous, feedFrequency: value as CollaborationFeedFrequencyValue }
                  : previous,
              )
            }
          >
            <SelectTrigger label={t("frequency")}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {COLLABORATION_FEED_FREQUENCIES.map((value) => (
                <SelectItem key={value} value={value}>
                  {t(`frequencyOptions.${value}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="space-y-4 p-6">
          <h3 className="text-sm font-semibold">{t("roles")}</h3>
          <div className="flex flex-wrap gap-1.5">
            {ASSIGNABLE_ROLES.map((role) => {
              const active = form.preferredRoles.includes(role);
              return (
                <button
                  key={role}
                  type="button"
                  onClick={() => toggleRole(role)}
                  aria-pressed={active}
                  className={`rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${
                    active
                      ? "border-transparent bg-primary text-primary-foreground"
                      : "bg-card text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {t(`roleLabels.${role}`)}
                </button>
              );
            })}
          </div>

          <h3 className="border-t pt-4 text-sm font-semibold">{t("projectTypes")}</h3>
          <div className="flex flex-wrap gap-1.5">
            {COLLABORATION_PROJECT_TYPES.map((value) => {
              const active = form.projectTypes.includes(value);
              return (
                <button
                  key={value}
                  type="button"
                  onClick={() => toggleProjectType(value)}
                  aria-pressed={active}
                  className={`rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${
                    active
                      ? "border-transparent bg-primary text-primary-foreground"
                      : "bg-card text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {t(`projectTypeLabels.${value}`)}
                </button>
              );
            })}
          </div>

          <h3 className="border-t pt-4 text-sm font-semibold">{t("categories")}</h3>
          {(categories.data?.length ?? 0) === 0 ? (
            <p className="text-xs text-muted-foreground">{t("noCategories")}</p>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {(categories.data ?? []).slice(0, 24).map((category) => {
                const active = form.preferredCategoryIds.includes(category.id);
                return (
                  <button
                    key={category.id}
                    type="button"
                    onClick={() => toggleCategory(category.id)}
                    aria-pressed={active}
                    className={`rounded-full border px-3 py-1 text-xs transition-colors ${
                      active
                        ? "border-[hsl(var(--teal))] bg-[hsl(var(--teal)/0.1)] text-foreground"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {category.name}
                  </button>
                );
              })}
            </div>
          )}

          <div className="border-t pt-4">
            <Input
              label={t("skills")}
              hint={t("skillsHint")}
              value={skillDraft}
              onChange={(event) => setSkillDraft(event.target.value)}
              placeholder="research, editing, translation"
            />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="space-y-4 p-6">
          <h3 className="text-sm font-semibold">{t("privacy")}</h3>
          <Switch
            label={t("allowInvitations")}
            description={t("allowInvitationsDesc")}
            checked={form.allowInvitations}
            onCheckedChange={(value) =>
              setForm((previous) =>
                previous ? { ...previous, allowInvitations: value } : previous,
              )
            }
          />
          <Switch
            label={t("showInSuggestions")}
            description={t("showInSuggestionsDesc")}
            checked={form.showInSuggestions}
            onCheckedChange={(value) =>
              setForm((previous) =>
                previous ? { ...previous, showInSuggestions: value } : previous,
              )
            }
          />
          <Switch
            label={t("notifyOnMatch")}
            description={t("notifyOnMatchDesc")}
            checked={form.notifyOnMatch}
            onCheckedChange={(value) =>
              setForm((previous) => (previous ? { ...previous, notifyOnMatch: value } : previous))
            }
          />
          {form.preferredRoles.length === 0 &&
            form.skills.length === 0 &&
            skillDraft.trim() === "" && (
              <Badge variant="outline" className="text-[10px]">
                {t("noSignals")}
              </Badge>
            )}
        </CardContent>
      </Card>

      <div className="flex justify-end">
        <Button onClick={() => void save()} loading={update.isPending}>
          <Save className="me-1.5 h-4 w-4" aria-hidden="true" />
          {tCommon("save")}
        </Button>
      </div>
    </div>
  );
}
