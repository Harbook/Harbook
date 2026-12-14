"use client";

import { useCallback, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import type { Editor } from "@tiptap/react";
import { History, Save, Send, Sparkles } from "lucide-react";
import { LoadingState } from "@/components/shared/loading-state";
import { ErrorState } from "@/components/shared/error-state";
import { AiPanel } from "@/components/ai/ai-panel";
import { DraftForm } from "@/components/forms/draft-form";
import { PublishForm } from "@/components/forms/publish-form";
import { useEditorDraft } from "@/hooks/use-editor";
import { useToast } from "@/hooks/use-toast";
import { ApiClientError } from "@/lib/api-client";
import { cn } from "@/lib/utils";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { VersionHistory } from "@/components/editor/version-history";
import { WordCount } from "@/components/editor/word-count";
import { SlashMenu } from "@/components/editor/slash-menu";
import { TiptapEditor } from "@/components/editor/tiptap-editor";
import { EditorToolbar } from "@/components/editor/toolbar";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { AutosaveIndicator } from "@/components/editor/autosave-indicator";

export interface EditorCanvasProps {
  draftId: string;
  /** CHANGE (published-editing): true when the URL carries a Book/Article id. */
  published?: boolean;
}

/**
 * CHANGE (published-editing): the editor canvas extracted from the route page
 * so both /editor/[id] (drafts) and /editor/published/[id] (live content)
 * share the exact same UI and behaviour.
 */
export function EditorCanvas({ draftId, published = false }: EditorCanvasProps) {
  const locale = useLocale();
  const t = useTranslations("editor");
  const tCommon = useTranslations("common");
  const tAi = useTranslations("ai");
  const tRoot = useTranslations();
  const toast = useToast();

  const [editor, setEditor] = useState<Editor | null>(null);
  const [publishOpen, setPublishOpen] = useState(false);
  const [versionsOpen, setVersionsOpen] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);

  const {
    draft,
    isLoading,
    isError,
    title,
    setTitle,
    content,
    setContent,
    wordCount,
    autosave,
    reload,
    applyServerDraft,
    snapshot,
    isSnapshotting,
    restore,
  } = useEditorDraft(draftId);

  const onReady = useCallback((instance: Editor) => setEditor(instance), []);
  const onChange = useCallback((json: Record<string, unknown>) => setContent(json), [setContent]);

  const saveSnapshot = async () => {
    try {
      await autosave.saveNow();
      await snapshot();
      toast.success(t("snapshotCreated"));
    } catch (error) {
      toast.error(
        tRoot("errors.generic"),
        error instanceof ApiClientError ? error.message : undefined,
      );
    }
  };

  if (isLoading) return <LoadingState />;
  if (isError || !draft) return <ErrorState onRetry={() => void reload()} />;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <AutosaveIndicator
            status={autosave.status}
            lastSavedAt={autosave.lastSavedAt}
            locale={locale}
            error={autosave.error}
            onSaveNow={() => void autosave.saveNow()}
            onReload={() => void reload()}
          />
          {/* CHANGE (published-editing): explicit badge when editing live content. */}
          {published && <Badge variant="success">{tCommon("published")}</Badge>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant={aiOpen ? "secondary" : "outline"}
            size="sm"
            onClick={() => setAiOpen((value) => !value)}
            aria-label={tAi("assistant")}
            aria-pressed={aiOpen}
            className={cn(
              aiOpen &&
                "bg-[hsl(var(--violet)/0.12)] text-[hsl(var(--violet))] hover:bg-[hsl(var(--violet)/0.2)]",
            )}
          >
            <Sparkles className="me-1.5 h-4 w-4" aria-hidden="true" />
            {tAi("assistant")}
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => void saveSnapshot()}
            loading={isSnapshotting}
          >
            <Save className="me-1.5 h-4 w-4" aria-hidden="true" />
            {t("snapshot")}
          </Button>
          <Button variant="outline" size="sm" onClick={() => setVersionsOpen(true)}>
            <History className="me-1.5 h-4 w-4" aria-hidden="true" />
            {t("versionHistory")}
          </Button>
          <Button size="sm" onClick={() => setPublishOpen(true)}>
            <Send className="me-1.5 h-4 w-4" aria-hidden="true" />
            {tCommon("publish")}
          </Button>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="min-w-0 space-y-3">
          <input
            aria-label={t("draftTitle")}
            className="w-full bg-transparent text-3xl font-semibold tracking-tight outline-none placeholder:text-muted-foreground"
            value={title}
            placeholder={t("titlePlaceholder")}
            onChange={(event) => setTitle(event.target.value)}
          />

          <EditorToolbar editor={editor} />

          <div className="relative">
            {/*
             * CHANGE (data-loss fix): mount Tiptap only AFTER the server
             * content is seeded. Mounting with null created an empty document
             * whose onChange fired before hydration; autosave then persisted
             * that empty doc over the real draft (the wipe loop seen in logs).
             */}
            {content !== null && (
              <TiptapEditor content={content} onChange={onChange} onReady={onReady} autoFocus />
            )}
            <SlashMenu editor={editor} />
          </div>

          <WordCount editor={editor} wordCount={wordCount} />
        </div>

        <aside className="space-y-4">
          {aiOpen && (
            <AiPanel editor={editor} documentTitle={title} onClose={() => setAiOpen(false)} />
          )}
          {/* Keep the autosave concurrency token in sync after a metadata save. */}
          <DraftForm draft={draft} onDraftUpdated={applyServerDraft} />
        </aside>
      </div>

      <Dialog open={publishOpen} onOpenChange={setPublishOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{t("publishOptions")}</DialogTitle>
            <DialogDescription>{draft.title || t("untitled")}</DialogDescription>
          </DialogHeader>
          <PublishForm
            draft={draft}
            prepare={() => autosave.saveNow()}
            onPublished={() => {
              setPublishOpen(false);
              void reload();
            }}
          />
        </DialogContent>
      </Dialog>

      <VersionHistory
        draftId={draft.id}
        open={versionsOpen}
        onOpenChange={setVersionsOpen}
        onRestore={async (version) => {
          await restore(version);
          toast.success(t("restored"));
        }}
      />
    </div>
  );
}
