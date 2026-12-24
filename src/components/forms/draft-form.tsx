"use client";

import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { Wand2 } from "lucide-react";
import { MediaPicker } from "../shared/media-picker";
import { SettingsSection } from "../settings/settings-section";
import { useToast } from "@/hooks/use-toast";
import { ApiClientError, api } from "@/lib/api-client";
import type { DraftDetail, DraftSummary } from "@/hooks/use-editor";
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
  /**
   * Notify the editor that the server produced a new draft revision.
   * The metadata PATCH bumps `updatedAt`, so the autosave hook must acknowledge
   * it or the next autosave fails with 409 CONFLICT.
   */
  onDraftUpdated?: (draft: DraftDetail) => void;
}

export function DraftForm({ draft, onDraftUpdated }: DraftFormProps) {
  const t = useTranslations("editor");
  const tCommon = useTranslations("common");
  const tRoot = useTranslations();
  const toast = useToast();
  const queryClient = useQueryClient();

  const [excerpt, setExcerpt] = useState(draft?.excerpt ?? "");
  const [coverImageUrl, setCoverImageUrl] = useState(draft?.coverImageUrl ?? "");
  const [categoryId, setCategoryId] = useState(draft?.categoryId ?? "none");
  const [tags, setTags] = useState((draft?.tags ?? []).map((tag) => tag.name).join(", "));
  const [saving, setSaving] = useState(false);
  const [studioOpen, setStudioOpen] = useState(false);

  /**
   * Seed the form once per draft id.
   * Re-seeding on every `draft` identity change discarded unsaved input (cover
   * image, excerpt, tags) because autosave refreshes the cached draft object
   * every few seconds.
   */
  const seededIdRef = useRef<string | null>(null);
  useEffect(() => {
    if (!draft?.id) return;
    if (seededIdRef.current === draft.id) return;
    seededIdRef.current = draft.id;
    setExcerpt(draft.excerpt ?? "");
    setCoverImageUrl(draft.coverImageUrl ?? "");
    setCategoryId(draft.categoryId ?? "none");
    setTags((draft.tags ?? []).map((tag) => tag.name).join(", "));
  }, [draft]);

  // Accept both response shapes: a bare array or an object wrapper.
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

  const save = async () => {
    if (!draft?.id) {
      toast.error(tRoot("errors.generic"));
      return;
    }

    setSaving(true);
    try {
      const payload = await api.patch<DraftDetail | { draft: DraftDetail }>(
        `/editor/drafts/${draft.id}`,
        {
          excerpt: excerpt.trim() || null,
          coverImageUrl: coverImageUrl.trim() || null,
          categoryId: categoryId === "none" ? null : categoryId,
          tags: tags
            .split(",")
            .map((tag) => tag.trim())
            .filter(Boolean)
            .slice(0, 10),
        },
      );

      // The endpoint may return the draft directly or wrapped in an envelope.
      const updated: DraftDetail | undefined =
        payload && "draft" in payload ? payload.draft : (payload as DraftDetail | undefined);

      if (updated?.id) {
        // Write the unwrapped DraftDetail: this is the shape the query stores.
        queryClient.setQueryData(["editor", "draft", draft.id], updated);
        onDraftUpdated?.(updated);
      } else {
        await queryClient.invalidateQueries({ queryKey: ["editor", "draft", draft.id] });
      }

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
          <SelectItem value="none">{tCommon("none")}</SelectItem>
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
            <DialogTitle>{draft?.title || t("untitled")}</DialogTitle>
          </DialogHeader>
          <CoverStudio
            title={draft?.title || t("untitled")}
            excerpt={excerpt || null}
            category={draft?.category?.name ?? null}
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
