"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { AlertTriangle, Check } from "lucide-react";
import { ApiClientError } from "@/lib/api-client";
import { useToast } from "@/hooks/use-toast";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { useResolveConflict, type ConflictRow } from "@/hooks/use-collaboration-merge";

export interface ConflictResolverProps {
  workspaceId: string;
  mrId: string;
  conflicts: ConflictRow[];
  canResolve: boolean;
}

/** Renders a plain paragraph node from free text for MANUAL resolution. */
function paragraphNode(text: string): unknown {
  const trimmed = text.trim();
  return trimmed
    ? { type: "paragraph", content: [{ type: "text", text: trimmed }] }
    : { type: "paragraph" };
}

export function ConflictResolver({
  workspaceId,
  mrId,
  conflicts,
  canResolve,
}: ConflictResolverProps) {
  const t = useTranslations("collaboration.conflicts");
  const tCommon = useTranslations("common");
  const tRoot = useTranslations();
  const toast = useToast();
  const resolve = useResolveConflict(workspaceId, mrId);
  const [manualKey, setManualKey] = useState<string | null>(null);
  const [manualText, setManualText] = useState("");

  if (conflicts.length === 0) return null;

  const onError = (error: unknown) =>
    toast.error(
      tRoot("errors.generic"),
      error instanceof ApiClientError ? error.message : undefined,
    );

  const pick = async (
    blockKey: string,
    resolution: "TAKE_OURS" | "TAKE_THEIRS" | "MANUAL",
    node?: unknown,
  ) => {
    try {
      await resolve.mutateAsync({ blockKey, resolution, ...(node ? { node } : {}) });
      toast.success(t("resolved"));
      setManualKey(null);
      setManualText("");
    } catch (error) {
      onError(error);
    }
  };

  const unresolved = conflicts.filter((conflict) => conflict.resolution === "UNRESOLVED").length;

  return (
    <Card className="border-[hsl(var(--amber)/0.5)]">
      <CardContent className="space-y-4 p-5">
        <div className="flex flex-wrap items-center gap-2">
          <AlertTriangle className="amber-text h-4 w-4" aria-hidden="true" />
          <h3 className="text-sm font-semibold">{t("title")}</h3>
          <Badge variant={unresolved > 0 ? "warning" : "success"}>
            {t("remaining", { count: unresolved })}
          </Badge>
        </div>
        <p className="text-xs leading-6 text-muted-foreground">{t("hint")}</p>

        <ul className="space-y-3">
          {conflicts.map((conflict) => (
            <li key={conflict.blockKey} className="space-y-2 rounded-lg border p-3">
              <div className="flex items-center gap-2">
                <Badge
                  variant={conflict.resolution === "UNRESOLVED" ? "warning" : "success"}
                  className="text-[10px]"
                >
                  {t(`resolution.${conflict.resolution}`)}
                </Badge>
                {conflict.resolution !== "UNRESOLVED" && (
                  <Check className="teal-text h-3.5 w-3.5" aria-hidden="true" />
                )}
              </div>

              <div className="grid gap-2 sm:grid-cols-3">
                <div className="rounded-md bg-muted/40 p-2">
                  <p className="text-[10px] font-semibold uppercase text-muted-foreground">
                    {t("base")}
                  </p>
                  <p className="whitespace-pre-wrap break-words text-xs leading-6">
                    {conflict.baseText || "—"}
                  </p>
                </div>
                <div className="rounded-md bg-[hsl(var(--ink)/0.06)] p-2">
                  <p className="text-[10px] font-semibold uppercase text-muted-foreground">
                    {t("ours")}
                  </p>
                  <p className="whitespace-pre-wrap break-words text-xs leading-6">
                    {conflict.oursText ?? t("deleted")}
                  </p>
                </div>
                <div className="rounded-md bg-[hsl(var(--teal)/0.08)] p-2">
                  <p className="text-[10px] font-semibold uppercase text-muted-foreground">
                    {t("theirs")}
                  </p>
                  <p className="whitespace-pre-wrap break-words text-xs leading-6">
                    {conflict.theirsText ?? t("deleted")}
                  </p>
                </div>
              </div>

              {canResolve && (
                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => void pick(conflict.blockKey, "TAKE_OURS")}
                    loading={resolve.isPending}
                  >
                    {t("takeOurs")}
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => void pick(conflict.blockKey, "TAKE_THEIRS")}
                    disabled={resolve.isPending}
                  >
                    {t("takeTheirs")}
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      setManualKey(conflict.blockKey);
                      setManualText(conflict.theirsText ?? conflict.oursText ?? "");
                    }}
                  >
                    {t("combine")}
                  </Button>
                </div>
              )}

              {manualKey === conflict.blockKey && (
                <div className="space-y-2">
                  <Textarea
                    label={t("combinedText")}
                    rows={4}
                    value={manualText}
                    onChange={(event) => setManualText(event.target.value)}
                  />
                  <div className="flex gap-2">
                    <Button
                      size="sm"
                      loading={resolve.isPending}
                      onClick={() =>
                        void pick(conflict.blockKey, "MANUAL", paragraphNode(manualText))
                      }
                    >
                      {tCommon("save")}
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => setManualKey(null)}>
                      {tCommon("cancel")}
                    </Button>
                  </div>
                </div>
              )}
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}
