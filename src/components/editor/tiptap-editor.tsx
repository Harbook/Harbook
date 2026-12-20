"use client";

import { useEffect, useMemo, useRef } from "react";
import { EditorContent, useEditor, type Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Underline from "@tiptap/extension-underline";
import Link from "@tiptap/extension-link";
import Image from "@tiptap/extension-image";
import TextAlign from "@tiptap/extension-text-align";
import Highlight from "@tiptap/extension-highlight";
import Placeholder from "@tiptap/extension-placeholder";
import CharacterCount from "@tiptap/extension-character-count";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";

export interface TiptapEditorProps {
  content: unknown;
  onChange(content: Record<string, unknown>, text: string): void;
  onReady?(editor: Editor): void;
  editable?: boolean;
  autoFocus?: boolean;
  className?: string;
}

/** Always return a fresh object so the editor never shares a mutable document. */
function emptyDocument(): Record<string, unknown> {
  return { type: "doc", content: [{ type: "paragraph" }] };
}

export function TiptapEditor({
  content,
  onChange,
  onReady,
  editable = true,
  autoFocus = false,
  className,
}: TiptapEditorProps) {
  const t = useTranslations("editor");

  // Suppresses the update event produced by a programmatic setContent call.
  // Tiptap v2 takes `emitUpdate` as a positional boolean, while v3 takes an
  // options object and defaults to emitting updates. Guarding the callback
  // works identically on both versions.
  const suppressEcho = useRef(false);
  // Fingerprint of the last document emitted by this editor instance.
  const lastEmitted = useRef<string | null>(null);

  const safeContent = useMemo<Record<string, unknown>>(() => {
    if (!content || typeof content !== "object") return emptyDocument();
    const candidate = content as Record<string, unknown>;
    if (candidate.type !== "doc") return emptyDocument();
    if (!Array.isArray(candidate.content))
      return { ...candidate, content: [{ type: "paragraph" }] };
    return candidate;
  }, [content]);

  const editor = useEditor({
    immediatelyRender: false,
    editable,
    autofocus: autoFocus ? "end" : false,
    extensions: [
      // NOTE: Tiptap v3 bundles Link, Underline and ListKeymap inside StarterKit.
      // When upgrading to v3, remove the standalone Underline and Link entries
      // below and configure `link` inside StarterKit.configure() instead,
      // otherwise Tiptap reports duplicate extension names.
      StarterKit.configure({
        heading: { levels: [1, 2, 3] },
        codeBlock: { HTMLAttributes: { class: "rounded-md bg-muted p-3 font-mono text-sm" } },
        blockquote: { HTMLAttributes: { class: "border-s-4 border-primary/40 ps-4 italic" } },
      }),
      Underline,
      Link.configure({
        openOnClick: false,
        autolink: true,
        protocols: ["http", "https", "mailto"],
        HTMLAttributes: { rel: "noopener noreferrer nofollow", target: "_blank" },
      }),
      Image.configure({ inline: false, allowBase64: false }),
      TextAlign.configure({ types: ["heading", "paragraph"] }),
      Highlight.configure({ multicolor: true }),
      Placeholder.configure({ placeholder: t("placeholder") }),
      CharacterCount,
    ],
    content: safeContent,
    editorProps: {
      attributes: {
        class: "tiptap content-prose min-h-[320px] px-1 py-3 focus:outline-none",
        spellcheck: "true",
      },
    },
    onUpdate: ({ editor: instance }) => {
      if (suppressEcho.current) return;
      const json = instance.getJSON() as Record<string, unknown>;
      lastEmitted.current = JSON.stringify(json);
      onChange(json, instance.getText());
    },
  });

  useEffect(() => {
    if (editor && onReady) onReady(editor);
  }, [editor, onReady]);

  useEffect(() => {
    if (editor) editor.setEditable(editable);
  }, [editor, editable]);

  /**
   * Apply external replacements only (version restore, explicit reload).
   * Documents that this editor just emitted are ignored, so the canvas is never
   * overwritten with a stale copy while the user is typing.
   */
  useEffect(() => {
    if (!editor || !content || typeof content !== "object") return;

    const incoming = JSON.stringify(safeContent);
    if (incoming === lastEmitted.current) return;
    if (incoming === JSON.stringify(editor.getJSON())) return;

    suppressEcho.current = true;
    try {
      editor.commands.setContent(safeContent);
    } finally {
      suppressEcho.current = false;
    }
    lastEmitted.current = incoming;
  }, [editor, content, safeContent]);

  return (
    <div className={cn("rounded-lg border bg-background", className)}>
      <EditorContent editor={editor} />
    </div>
  );
}
