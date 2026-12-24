"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useParams } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import type { Editor } from "@tiptap/react";
import { AlertTriangle, ChevronLeft, GitPullRequest } from "lucide-react";
import { Link, useRouter } from "@/i18n/navigation";
import { ApiClientError } from "@/lib/api-client";
import { useToast } from "@/hooks/use-toast";
import { LoadingState } from "@/components/shared/loading-state";
import { ErrorState } from "@/components/shared/error-state";
import { TiptapEditor } from "@/components/editor/tiptap-editor";
import { EditorToolbar } from "@/components/editor/toolbar";
import { WordCount } from "@/components/editor/word-count";
import { AutosaveIndicator } from "@/components/editor/autosave-indicator";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  useBranch,
  useBranchAutosave,
  useCreateMergeRequest,
} from "@/hooks/use-collaboration-merge";

export default function BranchEditorPage() {
  const { id, branchId } = useParams<{ id: string; branchId: string }>();
  const t = useTranslations("collaboration");
  const tCommon = useTranslations("common");
  const tRoot = useTranslations();
  const locale = useLocale();
  const toast = useToast();
  const router = useRouter();

  const branch = useBranch(id, branchId);
  const createRequest = useCreateMergeRequest(id);

  const [editor, setEditor] = useState<Editor | null>(null);
  const [title, setTitle] = useState("");
  const [content, setContent] = useState<unknown>(null);
  const [mrOpen, setMrOpen] = useState(false);
  const [mrTitle, setMrTitle] = useState("");
  const [mrDescription, setMrDescription] = useState("");

  const seeded = useRef<string | null>(null);
  useEffect(() => {
    const data = branch.data;
    if (!data || seeded.current === data.id) return;
    seeded.current = data.id;
    setTitle(data.title ?? data.targetTitle);
    setContent(data.content ?? { type: "doc", content: [{ type: "paragraph" }] });
    setMrTitle(data.title ?? data.targetTitle);
  }, [branch.data]);

  const autosave = useBranchAutosave({
    workspaceId: id,
    branchId,
    content,
    title,
    updatedAt: branch.data?.updatedAt ?? null,
    enabled: Boolean(branch.data?.canEdit) && content !== null,
  });

  const onReady = useCallback((instance: Editor) => setEditor(instance), []);
  const onChange = useCallback((json: Record<string, unknown>) => setContent(json), []);
  const onError = (error: unknown) =>
    toast.error(
      tRoot("errors.generic"),
      error instanceof ApiClientError ? error.message : undefined,
    );

  const reload = async () => {
    const result = await branch.refetch();
    if (result.data) {
      setTitle(result.data.title ?? result.data.targetTitle);
      setContent(result.data.content ?? null);
      autosave.acknowledge(result.data.updatedAt);
    }
  };

  const submitRequest = async () => {
    try {
      await autosave.saveNow();
      const request = await createRequest.mutateAsync({
        branchId,
        title: mrTitle.trim(),
        description: mrDescription.trim() || undefined,
      });
      toast.success(t("mr.created"));
      setMrOpen(false);
      router.push(`/collaboration/${id}/merge-requests/${request.id}`);
    } catch (error) {
      onError(error);
    }
  };

  if (branch.isLoading) return <LoadingState />;
  if (branch.isError || !branch.data) return <ErrorState onRetry={() => void branch.refetch()} />;
  const data = branch.data;

  return (
    <div className="space-y-4">
      <Link
        href={`/collaboration/${id}`}
        className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ChevronLeft className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
        {t("branches.backToWorkspace")}
      </Link>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="outline" className="font-mono text-[10px]">
            {data.name}
          </Badge>
          <Badge variant={data.status === "MERGED" ? "success" : "secondary"}>
            {t(`branches.status.${data.status}`)}
          </Badge>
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
          {data.mergeRequest ? (
            <Button asChild size="sm" variant="outline">
              <Link href={`/collaboration/${id}/merge-requests/${data.mergeRequest.id}`}>
                <GitPullRequest className="me-1.5 h-4 w-4" aria-hidden="true" />#
                {data.mergeRequest.number}
              </Link>
            </Button>
          ) : (
            data.canSubmit && (
              <Button size="sm" onClick={() => setMrOpen(true)}>
                <GitPullRequest className="me-1.5 h-4 w-4" aria-hidden="true" />
                {t("mr.create")}
              </Button>
            )
          )}
        </div>
      </div>

      <p className="rounded-lg border bg-muted/30 p-3 text-xs text-muted-foreground">
        {t("branches.editingHint", { document: data.targetTitle })}
      </p>

      {data.targetChanged && (
        <p className="flex items-start gap-2 rounded-lg border border-[hsl(var(--amber)/0.5)] bg-[hsl(var(--amber)/0.08)] p-3 text-xs">
          <AlertTriangle className="amber-text mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          {t("branches.targetMoved")}
        </p>
      )}

      <input
        aria-label={t("branches.documentTitle")}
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

      <Dialog open={mrOpen} onOpenChange={setMrOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{t("mr.create")}</DialogTitle>
          </DialogHeader>
          <Input
            label={t("mr.mrTitle")}
            value={mrTitle}
            onChange={(event) => setMrTitle(event.target.value)}
          />
          <Textarea
            label={t("mr.description")}
            rows={4}
            value={mrDescription}
            onChange={(event) => setMrDescription(event.target.value)}
          />
          <DialogFooter>
            <Button variant="outline" onClick={() => setMrOpen(false)}>
              {tCommon("cancel")}
            </Button>
            <Button
              onClick={() => void submitRequest()}
              loading={createRequest.isPending}
              disabled={!mrTitle.trim()}
            >
              {t("mr.submit")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
