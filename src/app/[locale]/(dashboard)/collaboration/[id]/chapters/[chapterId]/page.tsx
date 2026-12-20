"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useParams } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import type { Editor } from "@tiptap/react";
import { ChevronLeft, History, RotateCcw, MessageSquare, Save } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { ApiClientError } from "@/lib/api-client";
import { useToast } from "@/hooks/use-toast";
import { formatDate, formatRelativeTime } from "@/lib/format";
import { LoadingState } from "@/components/shared/loading-state";
import { ErrorState } from "@/components/shared/error-state";
import { EmptyState } from "@/components/shared/empty-state";
import { TiptapEditor } from "@/components/editor/tiptap-editor";
import { EditorToolbar } from "@/components/editor/toolbar";
import { WordCount } from "@/components/editor/word-count";
import { AutosaveIndicator } from "@/components/editor/autosave-indicator";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  useChapterAutosave,
  useChapterRevisions,
  useRestoreChapterRevision,
  useSnapshotChapter,
  useWorkspaceChapter,
} from "@/hooks/use-collaboration-content";

import { DiscussionsPanel } from "@/components/collaboration/discussions-panel";

export default function WorkspaceChapterEditorPage() {
  const { id, chapterId } = useParams<{ id: string; chapterId: string }>();
  const t = useTranslations("collaboration");
  const tEditor = useTranslations("editor");
  const tRoot = useTranslations();
  const locale = useLocale();
  const toast = useToast();
  const [discussionsOpen, setDiscussionsOpen] = useState(false);

  const chapter = useWorkspaceChapter(id, chapterId);
  const [editor, setEditor] = useState<Editor | null>(null);
  const [title, setTitle] = useState("");
  const [content, setContent] = useState<unknown>(null);
  const [versionsOpen, setVersionsOpen] = useState(false);

  const seeded = useRef<string | null>(null);
  useEffect(() => {
    const data = chapter.data;
    if (!data || seeded.current === data.id) return;
    seeded.current = data.id;
    setTitle(data.title);
    setContent(data.content ?? { type: "doc", content: [{ type: "paragraph" }] });
  }, [chapter.data]);

  const autosave = useChapterAutosave({
    workspaceId: id,
    chapterId,
    content,
    title,
    updatedAt: chapter.data?.updatedAt ?? null,
    enabled: Boolean(chapter.data?.canEdit) && content !== null,
  });

  const revisions = useChapterRevisions(id, chapterId, versionsOpen);
  const snapshot = useSnapshotChapter(id, chapterId);
  const restore = useRestoreChapterRevision(id, chapterId);

  const onReady = useCallback((instance: Editor) => setEditor(instance), []);
  const onChange = useCallback((json: Record<string, unknown>) => setContent(json), []);
  const onError = (error: unknown) =>
    toast.error(
      tRoot("errors.generic"),
      error instanceof ApiClientError ? error.message : undefined,
    );

  const reload = async () => {
    const result = await chapter.refetch();
    if (result.data) {
      setTitle(result.data.title);
      setContent(result.data.content ?? null);
      autosave.acknowledge(result.data.updatedAt);
      seeded.current = result.data.id;
    }
  };

  if (chapter.isLoading) return <LoadingState />;
  if (chapter.isError || !chapter.data)
    return <ErrorState onRetry={() => void chapter.refetch()} />;
  const data = chapter.data;

  return (
    <div className="space-y-4">
      <Link
        href={`/collaboration/${id}`}
        className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ChevronLeft className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
        {t("chapters.backToWorkspace")}
      </Link>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="outline">{t(`chapters.status.${data.workflowStatus}`)}</Badge>
          <AutosaveIndicator
            status={data.canEdit ? autosave.status : "idle"}
            lastSavedAt={autosave.lastSavedAt}
            locale={locale}
            error={autosave.error}
            onSaveNow={() => void autosave.saveNow()}
            onReload={() => void reload()}
          />
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={() => setVersionsOpen(true)}>
            <History className="me-1.5 h-4 w-4" aria-hidden="true" />
            {tEditor("versionHistory")}
          </Button>
          <Button variant="outline" size="sm" onClick={() => setDiscussionsOpen(true)}>
            <MessageSquare className="me-1.5 h-4 w-4" aria-hidden="true" />
            {t("discussions.chapterComments")}
          </Button>
          {data.canEdit && (
            <Button
              variant="outline"
              size="sm"
              loading={snapshot.isPending}
              onClick={async () => {
                try {
                  await autosave.saveNow();
                  await snapshot.mutateAsync(t("chapters.manualSnapshot"));
                  toast.success(tEditor("snapshotCreated"));
                } catch (error) {
                  onError(error);
                }
              }}
            >
              <Save className="me-1.5 h-4 w-4" aria-hidden="true" />
              {tEditor("snapshot")}
            </Button>
          )}
        </div>
      </div>

      {!data.canEdit && (
        <p className="rounded-lg border bg-muted/30 p-3 text-xs text-muted-foreground">
          {t("chapters.readOnly")}
        </p>
      )}

      <input
        aria-label={t("chapters.chapterTitle")}
        className="w-full bg-transparent text-3xl font-semibold tracking-tight outline-none placeholder:text-muted-foreground"
        value={title}
        readOnly={!data.canEdit}
        onChange={(event) => setTitle(event.target.value)}
      />

      <EditorToolbar editor={editor} />
      {content !== null && (
        <TiptapEditor
          content={content}
          onChange={onChange}
          onReady={onReady}
          editable={data.canEdit}
        />
      )}
      <WordCount editor={editor} wordCount={autosave.wordCount ?? data.wordCount} />

      <Dialog open={versionsOpen} onOpenChange={setVersionsOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{tEditor("versionHistory")}</DialogTitle>
          </DialogHeader>
          {revisions.isLoading ? (
            <LoadingState />
          ) : (revisions.data?.length ?? 0) === 0 ? (
            <EmptyState icon={History} title={tEditor("noVersions")} />
          ) : (
            <ul className="max-h-[60dvh] space-y-2 overflow-y-auto pe-1">
              {(revisions.data ?? []).map((revision) => (
                <li
                  key={revision.id}
                  className="flex items-center justify-between gap-3 rounded-lg border p-3"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium">
                      v{revision.version}
                      {revision.note && (
                        <span className="ms-2 font-normal text-muted-foreground">
                          {revision.note}
                        </span>
                      )}
                    </p>
                    <p className="text-[11px] text-muted-foreground">
                      {formatDate(revision.createdAt, locale)} ·{" "}
                      {formatRelativeTime(revision.createdAt, locale)}
                      {revision.createdBy &&
                        ` · ${revision.createdBy.name ?? revision.createdBy.username}`}
                    </p>
                  </div>
                  {data.canEdit && (
                    <Button
                      variant="outline"
                      size="sm"
                      loading={restore.isPending && restore.variables === revision.version}
                      onClick={async () => {
                        try {
                          const result = await restore.mutateAsync(revision.version);
                          setTitle(result.title);
                          setContent(result.content);
                          autosave.acknowledge(result.updatedAt);
                          toast.success(tEditor("restored"));
                          setVersionsOpen(false);
                        } catch (error) {
                          onError(error);
                        }
                      }}
                    >
                      <RotateCcw className="me-1.5 h-3.5 w-3.5" aria-hidden="true" />
                      {tEditor("restore")}
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </DialogContent>
      </Dialog>
      <Dialog open={discussionsOpen} onOpenChange={setDiscussionsOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>{t("discussions.chapterComments")}</DialogTitle>
          </DialogHeader>
          <DiscussionsPanel workspaceId={id} chapterId={chapterId} />
        </DialogContent>
      </Dialog>
    </div>
  );
}
