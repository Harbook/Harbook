"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Editor } from "@tiptap/react";
import { useLocale, useTranslations } from "next-intl";
import { useMutation } from "@tanstack/react-query";
import {
  ArrowRightFromLine,
  Copy,
  ListTree,
  Loader2,
  Replace,
  Sparkles,
  Square,
  ThumbsDown,
  ThumbsUp,
  Type,
  Wand2,
  X,
} from "lucide-react";
import { api, ApiClientError } from "@/lib/api-client";
// import {
//   Badge,
//   Button,
//   Card,
//   CardContent,
//   Select,
//   SelectContent,
//   SelectItem,
//   SelectTrigger,
//   SelectValue,
//   Textarea,
// } from "@/components/ui";
import { QuotaBar } from "./quota-bar";
import { useQuota } from "@/hooks/use-quota";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { Card, CardContent } from "../ui/card";
import { Button } from "../ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../ui/select";
import { Textarea } from "../ui/textarea";
import { Badge } from "../ui/badge";

type AiAction = "continue" | "rewrite" | "summarize" | "titles" | "outline" | "expand";
type AiTone = "neutral" | "vivid" | "formal" | "friendly" | "academic" | "persuasive";
type AiLength = "short" | "medium" | "long";

export interface AiPanelProps {
  editor: Editor | null;
  documentTitle: string;
  onClose?(): void;
  className?: string;
}

const ACTIONS: Array<{ key: AiAction; icon: typeof Sparkles }> = [
  { key: "continue", icon: ArrowRightFromLine },
  { key: "rewrite", icon: Wand2 },
  { key: "expand", icon: Type },
  { key: "summarize", icon: ListTree },
  { key: "titles", icon: Sparkles },
  { key: "outline", icon: ListTree },
];

const TONES: AiTone[] = ["neutral", "vivid", "formal", "friendly", "academic", "persuasive"];
const LENGTHS: AiLength[] = ["short", "medium", "long"];

export function AiPanel({ editor, documentTitle, onClose, className }: AiPanelProps) {
  const t = useTranslations("ai");
  const tCommon = useTranslations("common");
  const tErrors = useTranslations("errors");
  const locale = useLocale();
  const toast = useToast();
  const { quota, isLoading: quotaLoading, applyUsage, refetch } = useQuota();

  const [action, setAction] = useState<AiAction>("continue");
  const [tone, setTone] = useState<AiTone>("neutral");
  const [length, setLength] = useState<AiLength>("medium");
  const [instruction, setInstruction] = useState("");
  const [output, setOutput] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [usageId, setUsageId] = useState<string | null>(null);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [feedbackSent, setFeedbackSent] = useState<-1 | 1 | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const outputRef = useRef<HTMLDivElement>(null);

  useEffect(() => () => abortRef.current?.abort(), []);

  useEffect(() => {
    if (streaming && outputRef.current) {
      outputRef.current.scrollTop = outputRef.current.scrollHeight;
    }
  }, [output, streaming]);

  const sourceText = useCallback((): string => {
    if (!editor) return "";
    const { from, to } = editor.state.selection;
    if (to > from) return editor.state.doc.textBetween(from, to, "\n\n");
    return editor.getText();
  }, [editor]);

  const stop = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setStreaming(false);
  };

  const run = async () => {
    const text = sourceText().trim();
    if (!text) {
      setErrorText(t("noSource"));
      return;
    }

    setOutput("");
    setUsageId(null);
    setFeedbackSent(null);
    setErrorText(null);
    setStreaming(true);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const response = await fetch("/api/v1/editor/stream", {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          action,
          text,
          title: documentTitle,
          tone,
          length,
          language: locale,
          instruction: instruction.trim() || undefined,
        }),
        signal: controller.signal,
      });

      if (!response.ok || !response.body) {
        const payload = (await response.json().catch(() => null)) as {
          error?: { message?: string };
        } | null;
        throw new Error(payload?.error?.message ?? tErrors("generic"));
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let assembled = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        let boundary = buffer.indexOf("\n\n");
        while (boundary !== -1) {
          const frame = buffer.slice(0, boundary);
          buffer = buffer.slice(boundary + 2);
          boundary = buffer.indexOf("\n\n");

          const lines = frame.split(/\r?\n/);
          const eventLine = lines.find((line) => line.startsWith("event:"));
          const dataLines = lines
            .filter((line) => line.startsWith("data:"))
            .map((line) => line.slice(5).trim());
          if (!eventLine || dataLines.length === 0) continue;

          const event = eventLine.slice(6).trim();
          const raw = dataLines.join("\n");

          if (event === "delta") {
            try {
              const parsed = JSON.parse(raw) as { text?: string };
              if (parsed.text) {
                assembled += parsed.text;
                setOutput(assembled);
              }
            } catch {
              // Ignore partial frames.
            }
          } else if (event === "usage") {
            try {
              const parsed = JSON.parse(raw) as {
                usageId: string;
                requestsRemaining: number;
                tokensRemaining: number;
                text: string;
              };
              setUsageId(parsed.usageId);
              if (parsed.text) setOutput(parsed.text);
              applyUsage({
                requestsRemaining: parsed.requestsRemaining,
                tokensRemaining: parsed.tokensRemaining,
              });
            } catch {
              void refetch();
            }
          } else if (event === "error") {
            try {
              const parsed = JSON.parse(raw) as { message?: string };
              setErrorText(parsed.message ?? tErrors("generic"));
            } catch {
              setErrorText(tErrors("generic"));
            }
          }
        }
      }
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") {
        // Writer stopped the generation deliberately.
      } else {
        setErrorText(error instanceof Error ? error.message : tErrors("generic"));
        void refetch();
      }
    } finally {
      abortRef.current = null;
      setStreaming(false);
    }
  };

  const insert = () => {
    if (!editor || !output.trim()) return;
    editor
      .chain()
      .focus()
      .insertContent(output.trim().replace(/\n{2,}/g, "\n\n"))
      .run();
    toast.success(t("inserted"));
  };

  const replaceSelection = () => {
    if (!editor || !output.trim()) return;
    const { from, to } = editor.state.selection;
    if (to <= from) {
      insert();
      return;
    }
    editor.chain().focus().insertContentAt({ from, to }, output.trim()).run();
    toast.success(t("replaced"));
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(output.trim());
      toast.success(t("copied"));
    } catch {
      toast.error(tErrors("generic"));
    }
  };

  const feedback = useMutation({
    mutationFn: (rating: -1 | 1) => api.post("/ai/feedback", { usageId, rating }),
    onSuccess: (_data, rating) => {
      setFeedbackSent(rating);
      toast.success(t("feedbackThanks"));
    },
    onError: (error) =>
      toast.error(tErrors("generic"), error instanceof ApiClientError ? error.message : undefined),
  });

  const disabled = quota ? !quota.enabled || quota.requestsRemaining <= 0 : false;

  return (
    <Card
      className={cn(
        "ink-card grain flex max-h-[calc(100dvh-12rem)] flex-col overflow-hidden",
        className,
      )}
    >
      <div className="h-1 bg-gradient-to-r from-[hsl(var(--violet))] via-[hsl(var(--ink))] to-[hsl(var(--teal))]" />

      <CardContent className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-5">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[hsl(var(--violet)/0.14)]">
              <Sparkles className="h-4 w-4 text-[hsl(var(--violet))]" aria-hidden="true" />
            </span>
            <div>
              <h2 className="text-sm font-semibold tracking-tight">{t("assistant")}</h2>
              <p className="text-[11px] text-muted-foreground">{quota?.provider ?? "—"}</p>
            </div>
          </div>
          {onClose && (
            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8"
              onClick={onClose}
              aria-label={tCommon("close")}
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </Button>
          )}
        </div>

        <div className="grid grid-cols-2 gap-1.5">
          {ACTIONS.map((item) => {
            const Icon = item.icon;
            const active = action === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setAction(item.key)}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-2 text-xs font-medium transition-colors",
                  active
                    ? "border-[hsl(var(--violet)/0.5)] bg-[hsl(var(--violet)/0.12)] text-[hsl(var(--violet))]"
                    : "text-muted-foreground hover:bg-accent hover:text-foreground",
                )}
                aria-pressed={active}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span className="truncate">{t(`actions.${item.key}`)}</span>
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-2 gap-2">
          <Select value={tone} onValueChange={(value) => setTone(value as AiTone)}>
            <SelectTrigger label={t("tone")} className="h-9 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {TONES.map((value) => (
                <SelectItem key={value} value={value}>
                  {t(`tones.${value}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select value={length} onValueChange={(value) => setLength(value as AiLength)}>
            <SelectTrigger label={t("length")} className="h-9 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {LENGTHS.map((value) => (
                <SelectItem key={value} value={value}>
                  {t(`lengths.${value}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <Textarea
          label={t("instruction")}
          rows={2}
          value={instruction}
          onChange={(event) => setInstruction(event.target.value)}
          placeholder={t("instructionPlaceholder")}
          maxLength={500}
          className="text-xs"
        />

        <div className="flex gap-2">
          <Button
            className="flex-1"
            onClick={() => void run()}
            disabled={disabled || streaming || !editor}
            loading={streaming}
          >
            <Sparkles className="me-1.5 h-4 w-4" aria-hidden="true" />
            {streaming ? t("generating") : t("generate")}
          </Button>
          {streaming && (
            <Button variant="outline" onClick={stop} aria-label={t("stop")}>
              <Square className="h-4 w-4" aria-hidden="true" />
            </Button>
          )}
        </div>

        {disabled && quota && (
          <p className="rounded-md bg-[hsl(var(--amber)/0.12)] px-3 py-2 text-xs text-[hsl(var(--amber))]">
            {quota.requestsRemaining <= 0 ? t("quotaExhausted") : t("unavailable")}
          </p>
        )}

        {errorText && (
          <p
            role="alert"
            className="rounded-md bg-destructive/10 px-3 py-2 text-xs text-destructive"
          >
            {errorText}
          </p>
        )}

        {(output || streaming) && (
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                {t("result")}
              </span>
              {streaming && (
                <span className="inline-flex items-center gap-1 text-[11px] text-[hsl(var(--violet))]">
                  <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                  {t("streaming")}
                </span>
              )}
            </div>

            <div
              ref={outputRef}
              className="max-h-64 overflow-y-auto rounded-lg border bg-muted/40 p-3 text-sm leading-7"
            >
              <p className="whitespace-pre-wrap">{output}</p>
              {streaming && (
                <span className="ms-0.5 inline-block h-4 w-1.5 animate-pulse bg-[hsl(var(--violet))] align-middle" />
              )}
            </div>

            {!streaming && output.trim() && (
              <>
                <div className="flex flex-wrap gap-1.5">
                  <Button size="sm" onClick={insert}>
                    <ArrowRightFromLine className="me-1.5 h-3.5 w-3.5" aria-hidden="true" />
                    {t("insert")}
                  </Button>
                  <Button size="sm" variant="outline" onClick={replaceSelection}>
                    <Replace className="me-1.5 h-3.5 w-3.5" aria-hidden="true" />
                    {t("replace")}
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => void copy()}>
                    <Copy className="me-1.5 h-3.5 w-3.5" aria-hidden="true" />
                    {t("copy")}
                  </Button>
                </div>

                <div className="flex items-center gap-2 border-t pt-2">
                  <span className="text-[11px] text-muted-foreground">{t("wasHelpful")}</span>
                  <Button
                    variant="ghost"
                    size="icon"
                    className={cn("h-7 w-7", feedbackSent === 1 && "text-[hsl(var(--teal))]")}
                    onClick={() => feedback.mutate(1)}
                    disabled={feedback.isPending || feedbackSent !== null}
                    aria-label={t("helpful")}
                  >
                    <ThumbsUp className="h-3.5 w-3.5" aria-hidden="true" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    className={cn("h-7 w-7", feedbackSent === -1 && "text-destructive")}
                    onClick={() => feedback.mutate(-1)}
                    disabled={feedback.isPending || feedbackSent !== null}
                    aria-label={t("notHelpful")}
                  >
                    <ThumbsDown className="h-3.5 w-3.5" aria-hidden="true" />
                  </Button>
                  {usageId && (
                    <Badge variant="secondary" className="ms-auto text-[9px]">
                      {t("logged")}
                    </Badge>
                  )}
                </div>
              </>
            )}
          </div>
        )}

        <div className="mt-auto border-t pt-4">
          <QuotaBar quota={quota} loading={quotaLoading} />
        </div>
      </CardContent>
    </Card>
  );
}
