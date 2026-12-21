"use client";

import type { Editor } from "@tiptap/react";
import { useTranslations } from "next-intl";
import { readingTimeMinutes } from "@/lib/format";
import { cn } from "@/lib/utils";

export interface WordCountProps {
  editor?: Editor | null;
  wordCount?: number;
  className?: string;
}

export function WordCount({ editor, wordCount, className }: WordCountProps) {
  const t = useTranslations("editor");
  const tCommon = useTranslations("common");

  const characters = editor ? editor.storage.characterCount.characters() : 0;
  const words = wordCount ?? (editor ? editor.storage.characterCount.words() : 0);

  return (
    <div
      className={cn("flex flex-wrap items-center gap-3 text-xs text-muted-foreground", className)}
    >
      <span className="tabular-nums">{tCommon("words", { count: words })}</span>
      {editor && <span className="tabular-nums">{t("characters", { count: characters })}</span>}
      <span className="tabular-nums">
        {t("readingTime", { minutes: readingTimeMinutes(words) })}
      </span>
    </div>
  );
}
