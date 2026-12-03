"use client";

import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { Wand2 } from "lucide-react";
// import {
//   Button,
//   Dialog,
//   DialogContent,
//   DialogHeader,
//   DialogTitle,
//   Input,
//   Select,
//   SelectContent,
//   SelectItem,
//   SelectTrigger,
//   SelectValue,
//   Textarea,
// } from "@/components/ui";
import { MediaPicker } from "../shared/media-picker";
// import { CoverStudio } from "../ai";
import { SettingsSection } from "../settings/settings-section";
import { useToast } from "@/hooks/use-toast";
import { ApiClientError, api } from "@/lib/api-client";
import type { DraftSummary } from "@/hooks/use-editor";
import { CoverStudio } from "../ai/cover-studio";
import { Textarea } from "../ui/textarea";
import { Button } from "../ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "../ui/dialog";
import { Input } from "../ui/input";

interface CategoryOption {
  id: string;
  slug: string;
  name: string;
}

export interface DraftFormProps {
  draft: DraftSummary;
}

export function DraftForm({ draft }: DraftFormProps) {
  const t = useTranslations("editor");
  const tCommon = useTranslations("common");
  const tRoot = useTranslations();
  const toast = useToast();
  const queryClient = useQueryClient();

  const [excerpt, setExcerpt] = useState(draft.excerpt ?? "");
  const [coverImageUrl, setCoverImageUrl] = useState(draft.coverImageUrl ?? "");
  const [categoryId, setCategoryId] = useState(draft.categoryId ?? "none");
  const [tags, setTags] = useState(draft.tags.map((tag) => tag.name).join(", "));
  const [saving, setSaving] = useState(false);
  const [studioOpen, setStudioOpen] = useState(false);

  useEffect(() => {
    setExcerpt(draft.excerpt ?? "");
    setCoverImageUrl(draft.coverImageUrl ?? "");
    setCategoryId(draft.categoryId ?? "none");
    setTags(draft.tags.map((tag) => tag.name).join(", "));
  }, [draft]);

  const categories = useQuery({
    queryKey: ["categories", "active"],
    queryFn: () =>
      api.get<{ categories: CategoryOption[] }>("/categories").then((data) => data.categories),
    staleTime: 5 * 60_000,
  });

  const save = async () => {
    setSaving(true);
    try {
      await api.patch(`/editor/drafts/${draft.id}`, {
        excerpt: excerpt.trim() || null,
        coverImageUrl: coverImageUrl.trim() || null,
        categoryId: categoryId === "none" ? null : categoryId,
        tags: tags
          .split(",")
          .map((tag) => tag.trim())
          .filter(Boolean)
          .slice(0, 10),
      });
      await queryClient.invalidateQueries({ queryKey: ["editor", "draft", draft.id] });
      await queryClient.invalidateQueries({ queryKey: ["editor", "drafts"] });
      toast.success(tCommon("saved"));
    } catch (error) {
      toast.error(
        tRoot("errors.generic"),
        error instanceof ApiClientError ? error.message : undefined,
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <SettingsSection title={t("publishOptions")} description={t("tagsHint")}>
      <Textarea
        label={t("excerpt")}
        rows={3}
        value={excerpt}
        onChange={(event) => setExcerpt(event.target.value)}
      />

      <MediaPicker
        kind="COVER"
        label={t("coverImage")}
        aspect="2 / 3"
        value={coverImageUrl || null}
        onChange={(url) => setCoverImageUrl(url ?? "")}
      />

      <Button
        type="button"
        variant="outline"
        className="w-full"
        onClick={() => setStudioOpen(true)}
      >
        <Wand2 className="me-2 h-4 w-4" aria-hidden="true" />
        {t("coverStudio")}
      </Button>

      <Select value={categoryId} onValueChange={setCategoryId}>
        <SelectTrigger label={t("category")}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="none">{tCommon("free")}</SelectItem>
          {(categories.data ?? []).map((category) => (
            <SelectItem key={category.id} value={category.id}>
              {category.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      <Input
        label={t("tags")}
        hint={t("tagsHint")}
        value={tags}
        onChange={(event) => setTags(event.target.value)}
      />

      <Button type="button" onClick={() => void save()} loading={saving}>
        {tCommon("save")}
      </Button>

      <Dialog open={studioOpen} onOpenChange={setStudioOpen}>
        <DialogContent className="max-h-[92dvh] max-w-4xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{draft.title || t("untitled")}</DialogTitle>
          </DialogHeader>
          <CoverStudio
            title={draft.title || t("untitled")}
            excerpt={excerpt || null}
            category={draft.category?.name ?? null}
            currentCoverUrl={coverImageUrl || null}
            onApply={(url) => {
              setCoverImageUrl(url);
              setStudioOpen(false);
            }}
          />
        </DialogContent>
      </Dialog>
    </SettingsSection>
  );
}
