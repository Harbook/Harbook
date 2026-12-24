"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import type { Editor } from "@tiptap/react";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  FileText,
  Link2,
  Plus,
  Rocket,
  Save,
  Sparkles,
  Trash2,
  Upload,
} from "lucide-react";
import { useRouter } from "@/i18n/navigation";
import { api, ApiClientError } from "@/lib/api-client";
import { useToast } from "@/hooks/use-toast";
import { useUpload } from "@/hooks/use-upload";
import { cn } from "@/lib/utils";
import { formatBytes } from "@/lib/format";
import { TiptapEditor } from "@/components/editor/tiptap-editor";
import { EditorToolbar } from "@/components/editor/toolbar";
import { WordCount } from "@/components/editor/word-count";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent } from "@/components/ui/card";
import { Spinner } from "@/components/ui/spinner";
import type { OpportunityDetail } from "@/hooks/use-collaboration-opportunities";
import {
  useCreateApplication,
  type ApplicationReference,
} from "@/hooks/use-collaboration-applications";

const STEPS = ["role", "motivation", "proposal", "review"] as const;
type Step = (typeof STEPS)[number];

interface AttachedFile {
  id: string;
  assetId: string;
  label: string | null;
  url: string;
  mimeType: string;
  sizeBytes: number;
}

interface ApplicationFields {
  roleId: string | null;
  message: string;
  proposedContribution: string;
  experience: string | null;
  proposedChapterTitle: string | null;
  references: ApplicationReference[];
}

interface ProposalInput {
  title: string;
  content: unknown;
  outline: string | null;
}

/** True when the Tiptap document actually contains text, editor mounted or not. */
function documentHasText(value: unknown): boolean {
  if (!value || typeof value !== "object") return false;
  const node = value as { type?: string; text?: string; content?: unknown[] };
  if (node.type === "text" && typeof node.text === "string" && node.text.trim()) return true;
  return Array.isArray(node.content) ? node.content.some(documentHasText) : false;
}

function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value.trim());
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

export interface ApplicationComposerProps {
  opportunity: OpportunityDetail;
}

/**
 * Four-step application wizard.
 *
 * Every write takes the application id explicitly in its mutation variables,
 * so an id created mid-flow is never read from a stale hook closure.
 * A draft is created once; later saves PATCH it and append a new proposal
 * version only when the proposal actually changed.
 */
export function ApplicationComposer({ opportunity }: ApplicationComposerProps) {
  const t = useTranslations("collaboration.applications.composer");
  const tCommon = useTranslations("common");
  const tRoot = useTranslations();
  const toast = useToast();
  const router = useRouter();
  const queryClient = useQueryClient();

  const [stepIndex, setStepIndex] = useState(0);
  const [roleId, setRoleId] = useState(opportunity.roles[0]?.id ?? "");
  const [message, setMessage] = useState("");
  const [contribution, setContribution] = useState("");
  const [experience, setExperience] = useState("");
  const [chapterTitle, setChapterTitle] = useState("");
  const [proposalTitle, setProposalTitle] = useState("");
  const [outline, setOutline] = useState("");
  const [content, setContent] = useState<unknown>({
    type: "doc",
    content: [{ type: "paragraph" }],
  });
  const [editor, setEditor] = useState<Editor | null>(null);
  const [references, setReferences] = useState<ApplicationReference[]>([]);
  const [refLabel, setRefLabel] = useState("");
  const [refUrl, setRefUrl] = useState("");
  const [draftId, setDraftId] = useState<string | null>(null);
  const [attachments, setAttachments] = useState<AttachedFile[]>([]);

  // Ref mirrors the state so async flows read the freshest id immediately.
  const draftIdRef = useRef<string | null>(null);
  const savedProposalRef = useRef<string | null>(null);

  const createApplication = useCreateApplication();
  const { upload, uploading, progress } = useUpload();

  const step: Step = STEPS[stepIndex]!;
  const selectedRole = opportunity.roles.find((role) => role.id === roleId) ?? null;
  const words = editor?.storage.characterCount.words() ?? 0;
  const hasProposalText = documentHasText(content);
  const proposalReady = proposalTitle.trim().length >= 3 && hasProposalText;

  const onReady = useCallback((instance: Editor) => setEditor(instance), []);
  const onChange = useCallback((json: Record<string, unknown>) => setContent(json), []);

  const invalidate = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: ["collaboration", "applications"] });
    void queryClient.invalidateQueries({ queryKey: ["collaboration", "application"] });
    void queryClient.invalidateQueries({ queryKey: ["collaboration", "application-inbox"] });
    void queryClient.invalidateQueries({ queryKey: ["collaboration", "opportunity-detail"] });
  }, [queryClient]);

  const onError = (error: unknown) =>
    toast.error(
      tRoot("errors.generic"),
      error instanceof ApiClientError ? error.message : undefined,
    );

  const buildFields = (): ApplicationFields => ({
    roleId: roleId || null,
    message: message.trim(),
    proposedContribution: contribution.trim(),
    experience: experience.trim() || null,
    proposedChapterTitle: chapterTitle.trim() || null,
    references,
  });

  const buildProposal = (): ProposalInput => ({
    title: proposalTitle.trim(),
    content,
    outline: outline.trim() || null,
  });

  const proposalSignature = () =>
    JSON.stringify({ t: proposalTitle.trim(), c: content, o: outline.trim() });

  /** PATCH the draft, appending a proposal version only when it changed. */
  const saveMutation = useMutation({
    mutationFn: async (vars: {
      id: string;
      fields: ApplicationFields;
      proposal?: ProposalInput;
    }) => {
      await api.patch(`/collaboration/applications/${vars.id}`, vars.fields);
      if (vars.proposal) {
        await api.post(`/collaboration/applications/${vars.id}/proposals`, vars.proposal);
      }
    },
    onSuccess: invalidate,
  });

  const submitMutation = useMutation({
    mutationFn: async (vars: {
      id: string;
      fields: ApplicationFields;
      proposal?: ProposalInput;
    }) => {
      await api.patch(`/collaboration/applications/${vars.id}`, vars.fields);
      if (vars.proposal) {
        await api.post(`/collaboration/applications/${vars.id}/proposals`, vars.proposal);
      }
      await api.post(`/collaboration/applications/${vars.id}/submit`, {});
    },
    onSuccess: invalidate,
  });

  const attachMutation = useMutation({
    mutationFn: (vars: { id: string; assetId: string }) =>
      api.post<{ attachment: AttachedFile }>(`/collaboration/applications/${vars.id}/attachments`, {
        assetId: vars.assetId,
      }),
    onSuccess: invalidate,
  });

  const busy =
    createApplication.isPending ||
    saveMutation.isPending ||
    submitMutation.isPending ||
    attachMutation.isPending ||
    uploading;

  const rememberDraft = (id: string) => {
    draftIdRef.current = id;
    setDraftId(id);
  };

  /** Creates the draft once and returns its id — never creates a second one. */
  const ensureDraft = async (withProposal: boolean): Promise<string> => {
    if (draftIdRef.current) return draftIdRef.current;
    const includeProposal = withProposal && proposalReady;
    const created = await createApplication.mutateAsync({
      opportunityId: opportunity.id,
      ...buildFields(),
      ...(includeProposal ? { proposal: buildProposal() } : {}),
      submit: false,
    });
    rememberDraft(created.id);
    if (includeProposal) savedProposalRef.current = proposalSignature();
    return created.id;
  };

  const saveDraft = async () => {
    try {
      if (!draftIdRef.current) {
        const id = await ensureDraft(true);
        toast.success(t("draftSaved"));
        router.push(`/collaboration/applications/${id}`);
        return;
      }
      const signature = proposalSignature();
      const proposalChanged = proposalReady && signature !== savedProposalRef.current;
      await saveMutation.mutateAsync({
        id: draftIdRef.current,
        fields: buildFields(),
        ...(proposalChanged ? { proposal: buildProposal() } : {}),
      });
      if (proposalChanged) savedProposalRef.current = signature;
      toast.success(t("draftUpdated"));
    } catch (error) {
      onError(error);
    }
  };

  const submit = async () => {
    if (!proposalReady) {
      toast.error(t("proposalRequired"));
      return;
    }
    try {
      const signature = proposalSignature();
      if (!draftIdRef.current) {
        const created = await createApplication.mutateAsync({
          opportunityId: opportunity.id,
          ...buildFields(),
          proposal: buildProposal(),
          submit: true,
        });
        rememberDraft(created.id);
        savedProposalRef.current = signature;
        toast.success(t("submitted"));
        router.push(`/collaboration/applications/${created.id}`);
        return;
      }
      const id = draftIdRef.current;
      const proposalChanged = signature !== savedProposalRef.current;
      await submitMutation.mutateAsync({
        id,
        fields: buildFields(),
        ...(proposalChanged ? { proposal: buildProposal() } : {}),
      });
      savedProposalRef.current = signature;
      toast.success(t("submitted"));
      router.push(`/collaboration/applications/${id}`);
    } catch (error) {
      onError(error);
    }
  };

  const onUpload = async (file: File) => {
    try {
      const id = await ensureDraft(false);
      const result = await upload(file, "FILE");
      const response = await attachMutation.mutateAsync({ id, assetId: result.asset.id });
      setAttachments((previous) => [...previous, response.attachment]);
      toast.success(t("attached"));
    } catch (error) {
      onError(error);
    }
  };

  const addReference = () => {
    if (!refLabel.trim()) return;
    if (!isHttpUrl(refUrl)) {
      toast.error(t("invalidReferenceUrl"));
      return;
    }
    setReferences((previous) =>
      [...previous, { label: refLabel.trim(), url: refUrl.trim() }].slice(0, 10),
    );
    setRefLabel("");
    setRefUrl("");
  };

  const stepValid = useMemo(() => {
    if (step === "role") return Boolean(roleId) || opportunity.roles.length === 0;
    if (step === "motivation")
      return message.trim().length >= 20 && contribution.trim().length >= 20;
    if (step === "proposal") return proposalReady;
    return true;
  }, [step, roleId, opportunity.roles.length, message, contribution, proposalReady]);

  return (
    <Card className="ink-card grain overflow-hidden">
      <div className="h-1.5 bg-gradient-to-r from-[hsl(var(--teal))] via-[hsl(var(--ink))] to-[hsl(var(--amber))]" />
      <CardContent className="space-y-6 p-6">
        {/* ── Stepper ── */}
        <div className="space-y-3">
          <div className="flex items-center gap-2">
            <Sparkles className="teal-text h-4 w-4" aria-hidden="true" />
            <h2 className="text-sm font-semibold">{t("title")}</h2>
            <Badge variant="outline" className="ms-auto text-[10px] tabular-nums">
              {stepIndex + 1} / {STEPS.length}
            </Badge>
          </div>
          <div className="h-1 overflow-hidden rounded-full bg-muted">
            <div
              className="h-full rounded-full bg-gradient-to-r from-[hsl(var(--teal))] to-[hsl(var(--ink))] transition-all"
              style={{ width: `${((stepIndex + 1) / STEPS.length) * 100}%` }}
            />
          </div>
          <ol className="flex flex-wrap gap-1.5">
            {STEPS.map((key, index) => (
              <li key={key}>
                <button
                  type="button"
                  onClick={() => index < stepIndex && setStepIndex(index)}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-medium transition-colors",
                    index === stepIndex
                      ? "border-transparent bg-primary text-primary-foreground"
                      : index < stepIndex
                        ? "text-muted-foreground hover:text-foreground"
                        : "text-muted-foreground/60",
                  )}
                >
                  <span className="tabular-nums">{index < stepIndex ? "✓" : index + 1}</span>
                  {t(`steps.${key}`)}
                </button>
              </li>
            ))}
          </ol>
          {draftId && <p className="text-[11px] text-muted-foreground">{t("draftSaved")}</p>}
        </div>

        {/* ── Step 1 — role ── */}
        {step === "role" && (
          <div className="space-y-3">
            {opportunity.roles.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t("noRoles")}</p>
            ) : (
              <div className="grid gap-2">
                {opportunity.roles.map((role) => (
                  <button
                    key={role.id}
                    type="button"
                    onClick={() => setRoleId(role.id)}
                    className={cn(
                      "rounded-xl border p-4 text-start transition-all",
                      roleId === role.id
                        ? "border-[hsl(var(--teal))] bg-[hsl(var(--teal)/0.07)] ring-1 ring-[hsl(var(--teal)/0.35)]"
                        : "hover:border-[hsl(var(--ink)/0.4)]",
                    )}
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold">{role.title}</span>
                      {role.chapter && (
                        <Badge variant="secondary" className="text-[10px]">
                          {role.chapter.title}
                        </Badge>
                      )}
                      <Badge variant="outline" className="ms-auto text-[10px] tabular-nums">
                        {t("spotsLeft", { count: role.slotsLeft })}
                      </Badge>
                      {roleId === role.id && (
                        <Check className="teal-text h-4 w-4" aria-hidden="true" />
                      )}
                    </div>
                    {role.description && (
                      <p className="mt-1 text-xs leading-6 text-muted-foreground">
                        {role.description}
                      </p>
                    )}
                    {role.expectedContribution && (
                      <p className="mt-1 text-[11px] leading-6">
                        <span className="font-medium">{t("expects")}: </span>
                        {role.expectedContribution}
                      </p>
                    )}
                  </button>
                ))}
              </div>
            )}
            {selectedRole?.chapter && (
              <Input
                label={t("proposedChapterTitle")}
                hint={tCommon("optional")}
                value={chapterTitle}
                onChange={(event) => setChapterTitle(event.target.value)}
              />
            )}
          </div>
        )}

        {/* ── Step 2 — motivation ── */}
        {step === "motivation" && (
          <div className="space-y-4">
            <Textarea
              label={t("message")}
              hint={t("messageHint")}
              rows={4}
              value={message}
              onChange={(event) => setMessage(event.target.value)}
            />
            <Textarea
              label={t("contribution")}
              hint={t("contributionHint")}
              rows={4}
              value={contribution}
              onChange={(event) => setContribution(event.target.value)}
            />
            <Textarea
              label={t("experience")}
              hint={tCommon("optional")}
              rows={3}
              value={experience}
              onChange={(event) => setExperience(event.target.value)}
            />
          </div>
        )}

        {/* ── Step 3 — proposal ── */}
        {step === "proposal" && (
          <div className="space-y-4">
            <Input
              label={t("proposalTitle")}
              value={proposalTitle}
              onChange={(event) => setProposalTitle(event.target.value)}
            />
            <div className="space-y-2">
              <EditorToolbar editor={editor} />
              <TiptapEditor content={content} onChange={onChange} onReady={onReady} />
              <WordCount editor={editor} />
            </div>
            <Textarea
              label={t("outline")}
              hint={tCommon("optional")}
              rows={3}
              value={outline}
              onChange={(event) => setOutline(event.target.value)}
            />
            <div className="space-y-2 rounded-xl border bg-muted/20 p-4">
              <p className="flex items-center gap-2 text-xs font-semibold">
                <Link2 className="teal-text h-3.5 w-3.5" aria-hidden="true" />
                {t("references")}
              </p>
              {references.length > 0 && (
                <ul className="space-y-1">
                  {references.map((reference, index) => (
                    <li
                      key={`${reference.url}-${index}`}
                      className="flex items-center gap-2 text-xs"
                    >
                      <span className="min-w-0 flex-1 truncate">{reference.label}</span>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-6 text-destructive"
                        aria-label={tCommon("delete")}
                        onClick={() => setReferences((prev) => prev.filter((_, i) => i !== index))}
                      >
                        <Trash2 className="h-3 w-3" aria-hidden="true" />
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
              <div className="flex flex-wrap gap-2">
                <Input
                  value={refLabel}
                  onChange={(event) => setRefLabel(event.target.value)}
                  placeholder={t("referenceLabel")}
                  className="h-9 min-w-[140px] flex-1 text-xs"
                />
                <Input
                  value={refUrl}
                  onChange={(event) => setRefUrl(event.target.value)}
                  placeholder="https://…"
                  dir="ltr"
                  className="h-9 min-w-[160px] flex-1 text-xs"
                />
                <Button size="sm" variant="outline" onClick={addReference}>
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                </Button>
              </div>
            </div>
          </div>
        )}

        {/* ── Step 4 — review + attachments ── */}
        {step === "review" && (
          <div className="space-y-4">
            <div className="space-y-2 rounded-xl border bg-muted/20 p-4 text-xs">
              <p className="font-semibold">{t("summary")}</p>
              <p>
                <span className="text-muted-foreground">{t("steps.role")}: </span>
                {selectedRole?.title ?? "—"}
              </p>
              <p>
                <span className="text-muted-foreground">{t("proposalTitle")}: </span>
                {proposalTitle || "—"}
              </p>
              <p className="tabular-nums">
                <span className="text-muted-foreground">{t("words")}: </span>
                {words}
              </p>
              <p className="tabular-nums">
                <span className="text-muted-foreground">{t("references")}: </span>
                {references.length}
              </p>
            </div>

            <div className="space-y-2 rounded-xl border p-4">
              <p className="flex items-center gap-2 text-xs font-semibold">
                <Upload className="amber-text h-3.5 w-3.5" aria-hidden="true" />
                {t("attachments")}
              </p>
              <p className="text-[11px] text-muted-foreground">{t("attachmentsHint")}</p>
              {attachments.length > 0 && (
                <ul className="space-y-1">
                  {attachments.map((item) => (
                    <li key={item.id} className="flex items-center gap-2 text-xs">
                      <FileText className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <a
                        href={item.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="min-w-0 flex-1 truncate text-primary hover:underline"
                      >
                        {item.label ?? item.url.split("/").pop()}
                      </a>
                      <span className="tabular-nums text-muted-foreground">
                        {formatBytes(item.sizeBytes)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-xs font-medium hover:bg-accent">
                {uploading ? (
                  <Spinner size="sm" />
                ) : (
                  <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                {uploading ? `${progress}%` : t("uploadFile")}
                <input
                  type="file"
                  className="hidden"
                  disabled={busy}
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    if (file) void onUpload(file);
                    event.target.value = "";
                  }}
                />
              </label>
              {!draftId && (
                <p className="text-[11px] text-muted-foreground">{t("uploadCreatesDraft")}</p>
              )}
            </div>

            <p className="rounded-lg border bg-[hsl(var(--teal)/0.06)] p-3 text-[11px] leading-6">
              {t("isolationNote")}
            </p>
          </div>
        )}

        {/* ── Footer ── */}
        <div className="flex flex-wrap items-center gap-2 border-t pt-4">
          {stepIndex > 0 && (
            <Button
              variant="outline"
              size="sm"
              disabled={busy}
              onClick={() => setStepIndex((value) => value - 1)}
            >
              <ArrowLeft className="me-1.5 h-3.5 w-3.5 rtl:rotate-180" aria-hidden="true" />
              {tCommon("previous")}
            </Button>
          )}
          {stepIndex >= 1 && (
            <Button variant="ghost" size="sm" onClick={() => void saveDraft()} loading={busy}>
              <Save className="me-1.5 h-3.5 w-3.5" aria-hidden="true" />
              {t("saveDraft")}
            </Button>
          )}
          <div className="ms-auto flex gap-2">
            {stepIndex < STEPS.length - 1 ? (
              <Button
                size="sm"
                disabled={!stepValid || busy}
                onClick={() => setStepIndex((value) => value + 1)}
              >
                {tCommon("next")}
                <ArrowRight className="ms-1.5 h-3.5 w-3.5 rtl:rotate-180" aria-hidden="true" />
              </Button>
            ) : (
              <Button
                size="sm"
                onClick={() => void submit()}
                loading={busy}
                disabled={!proposalReady}
              >
                <Rocket className="me-1.5 h-3.5 w-3.5" aria-hidden="true" />
                {t("submit")}
              </Button>
            )}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
