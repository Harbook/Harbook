"use client";

import { useEffect, useMemo } from "react";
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

export function TiptapEditor({
  content,
  onChange,
  onReady,
  editable = true,
  autoFocus = false,
  className,
}: TiptapEditorProps) {
  const t = useTranslations("editor");

  // BULLETPROOF CONTENT PARSING: Ensure Tiptap never receives undefined or malformed content
  const safeContent = useMemo(() => {
    if (!content) return { type: "doc", content: [{ type: "paragraph" }] };
    if (typeof content === "object" && content !== null) {
      const obj = content as Record<string, unknown>;
      if (!Array.isArray(obj.content)) {
        return { ...obj, content: [{ type: "paragraph" }] };
      }
    }
    return content;
  }, [content]);

  const editor = useEditor({
    immediatelyRender: false,
    editable,
    autofocus: autoFocus ? "end" : false,
    extensions: [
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
      onChange(instance.getJSON() as Record<string, unknown>, instance.getText());
    },
  });

  useEffect(() => {
    if (editor && onReady) onReady(editor);
  }, [editor, onReady]);

  useEffect(() => {
    if (editor) editor.setEditable(editable);
  }, [editor, editable]);

  // External replacements (version restore, reload) sync into the canvas safely.
  useEffect(() => {
    if (!editor || !content) return;
    const incoming = JSON.stringify(content);
    if (incoming !== JSON.stringify(editor.getJSON())) {
      const safeSetContent =
        typeof content === "object" && content !== null && "type" in content
          ? (content as Record<string, unknown>)
          : { type: "doc", content: [{ type: "paragraph" }] };

      editor.commands.setContent(safeSetContent, false);
    }
  }, [editor, content]);

  return (
    <div className={cn("rounded-lg border bg-background", className)}>
      <EditorContent editor={editor} />
    </div>
  );
}
