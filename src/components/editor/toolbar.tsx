"use client";

import { useState } from "react";
import type { Editor } from "@tiptap/react";
import { useTranslations } from "next-intl";
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Bold,
  Code,
  Code2,
  Heading1,
  Heading2,
  Heading3,
  Highlighter,
  Image as ImageIcon,
  Italic,
  Link2,
  List,
  ListOrdered,
  Minus,
  Quote,
  Redo2,
  Strikethrough,
  Underline as UnderlineIcon,
  Undo2,
  type LucideIcon,
} from "lucide-react";
import {
  Button,
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
} from "@/components/ui";
import { cn } from "@/lib/utils";

interface ToolbarButtonProps {
  icon: LucideIcon;
  label: string;
  active?: boolean;
  disabled?: boolean;
  onClick(): void;
}

function ToolbarButton({ icon: Icon, label, active, disabled, onClick }: ToolbarButtonProps) {
  return (
    <Button
      type="button"
      variant={active ? "secondary" : "ghost"}
      size="icon"
      className={cn("h-8 w-8", active && "text-primary")}
      aria-label={label}
      title={label}
      aria-pressed={active ?? false}
      disabled={disabled}
      onClick={onClick}
    >
      <Icon className="h-4 w-4" aria-hidden="true" />
    </Button>
  );
}

function Divider() {
  return <span className="mx-1 h-6 w-px bg-border" aria-hidden="true" />;
}

function isUsableUrl(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith("/")) return true;
  try {
    const url = new URL(trimmed);
    return url.protocol === "http:" || url.protocol === "https:" || url.protocol === "mailto:";
  } catch {
    return false;
  }
}

export interface EditorToolbarProps {
  editor: Editor | null;
  className?: string;
}

export function EditorToolbar({ editor, className }: EditorToolbarProps) {
  const t = useTranslations("editor");
  const [linkOpen, setLinkOpen] = useState(false);
  const [imageOpen, setImageOpen] = useState(false);
  const [url, setUrl] = useState("");
  const [urlError, setUrlError] = useState<string | null>(null);

  const disabled = !editor;

  const openLink = () => {
    setUrl((editor?.getAttributes("link").href as string | undefined) ?? "");
    setUrlError(null);
    setLinkOpen(true);
  };

  const openImage = () => {
    setUrl("");
    setUrlError(null);
    setImageOpen(true);
  };

  const applyLink = () => {
    if (!editor) return;
    if (!url.trim()) {
      editor.chain().focus().extendMarkRange("link").unsetLink().run();
      setLinkOpen(false);
      return;
    }
    if (!isUsableUrl(url)) {
      setUrlError(t("invalidUrl"));
      return;
    }
    editor.chain().focus().extendMarkRange("link").setLink({ href: url.trim() }).run();
    setLinkOpen(false);
  };

  const applyImage = () => {
    if (!editor) return;
    if (!isUsableUrl(url)) {
      setUrlError(t("invalidUrl"));
      return;
    }
    editor.chain().focus().setImage({ src: url.trim() }).run();
    setImageOpen(false);
  };

  return (
    <>
      <div
        role="toolbar"
        aria-label={t("draftTitle")}
        className={cn(
          "sticky top-16 z-20 flex flex-wrap items-center gap-0.5 rounded-lg border bg-background/95 p-1.5 backdrop-blur",
          className,
        )}
      >
        <ToolbarButton
          icon={Undo2}
          label={t("undo")}
          disabled={disabled || !editor?.can().undo()}
          onClick={() => editor?.chain().focus().undo().run()}
        />
        <ToolbarButton
          icon={Redo2}
          label={t("redo")}
          disabled={disabled || !editor?.can().redo()}
          onClick={() => editor?.chain().focus().redo().run()}
        />
        <Divider />

        <ToolbarButton
          icon={Bold}
          label={t("bold")}
          active={editor?.isActive("bold")}
          disabled={disabled}
          onClick={() => editor?.chain().focus().toggleBold().run()}
        />
        <ToolbarButton
          icon={Italic}
          label={t("italic")}
          active={editor?.isActive("italic")}
          disabled={disabled}
          onClick={() => editor?.chain().focus().toggleItalic().run()}
        />
        <ToolbarButton
          icon={UnderlineIcon}
          label={t("underline")}
          active={editor?.isActive("underline")}
          disabled={disabled}
          onClick={() => editor?.chain().focus().toggleUnderline().run()}
        />
        <ToolbarButton
          icon={Strikethrough}
          label={t("strike")}
          active={editor?.isActive("strike")}
          disabled={disabled}
          onClick={() => editor?.chain().focus().toggleStrike().run()}
        />
        <ToolbarButton
          icon={Code}
          label={t("inlineCode")}
          active={editor?.isActive("code")}
          disabled={disabled}
          onClick={() => editor?.chain().focus().toggleCode().run()}
        />
        <ToolbarButton
          icon={Highlighter}
          label={t("highlight")}
          active={editor?.isActive("highlight")}
          disabled={disabled}
          onClick={() => editor?.chain().focus().toggleHighlight().run()}
        />
        <Divider />

        <ToolbarButton
          icon={Heading1}
          label={t("heading1")}
          active={editor?.isActive("heading", { level: 1 })}
          disabled={disabled}
          onClick={() => editor?.chain().focus().toggleHeading({ level: 1 }).run()}
        />
        <ToolbarButton
          icon={Heading2}
          label={t("heading2")}
          active={editor?.isActive("heading", { level: 2 })}
          disabled={disabled}
          onClick={() => editor?.chain().focus().toggleHeading({ level: 2 }).run()}
        />
        <ToolbarButton
          icon={Heading3}
          label={t("heading3")}
          active={editor?.isActive("heading", { level: 3 })}
          disabled={disabled}
          onClick={() => editor?.chain().focus().toggleHeading({ level: 3 }).run()}
        />
        <Divider />

        <ToolbarButton
          icon={List}
          label={t("bulletList")}
          active={editor?.isActive("bulletList")}
          disabled={disabled}
          onClick={() => editor?.chain().focus().toggleBulletList().run()}
        />
        <ToolbarButton
          icon={ListOrdered}
          label={t("orderedList")}
          active={editor?.isActive("orderedList")}
          disabled={disabled}
          onClick={() => editor?.chain().focus().toggleOrderedList().run()}
        />
        <ToolbarButton
          icon={Quote}
          label={t("quote")}
          active={editor?.isActive("blockquote")}
          disabled={disabled}
          onClick={() => editor?.chain().focus().toggleBlockquote().run()}
        />
        <ToolbarButton
          icon={Code2}
          label={t("codeBlock")}
          active={editor?.isActive("codeBlock")}
          disabled={disabled}
          onClick={() => editor?.chain().focus().toggleCodeBlock().run()}
        />
        <ToolbarButton
          icon={Minus}
          label={t("divider")}
          disabled={disabled}
          onClick={() => editor?.chain().focus().setHorizontalRule().run()}
        />
        <Divider />

        <ToolbarButton
          icon={AlignLeft}
          label={t("alignLeft")}
          active={editor?.isActive({ textAlign: "left" })}
          disabled={disabled}
          onClick={() => editor?.chain().focus().setTextAlign("left").run()}
        />
        <ToolbarButton
          icon={AlignCenter}
          label={t("alignCenter")}
          active={editor?.isActive({ textAlign: "center" })}
          disabled={disabled}
          onClick={() => editor?.chain().focus().setTextAlign("center").run()}
        />
        <ToolbarButton
          icon={AlignRight}
          label={t("alignRight")}
          active={editor?.isActive({ textAlign: "right" })}
          disabled={disabled}
          onClick={() => editor?.chain().focus().setTextAlign("right").run()}
        />
        <Divider />

        <ToolbarButton
          icon={Link2}
          label={t("link")}
          active={editor?.isActive("link")}
          disabled={disabled}
          onClick={openLink}
        />
        <ToolbarButton
          icon={ImageIcon}
          label={t("image")}
          disabled={disabled}
          onClick={openImage}
        />
      </div>

      <Dialog open={linkOpen} onOpenChange={setLinkOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{t("insertLink")}</DialogTitle>
          </DialogHeader>
          <Input
            label={t("linkUrl")}
            value={url}
            error={urlError ?? undefined}
            onChange={(event) => setUrl(event.target.value)}
            placeholder="https://"
          />
          <DialogFooter>
            <Button variant="ghost" onClick={() => setLinkOpen(false)}>
              {t("remove")}
            </Button>
            <Button onClick={applyLink}>{t("apply")}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={imageOpen} onOpenChange={setImageOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{t("insertImage")}</DialogTitle>
          </DialogHeader>
          <Input
            label={t("imageUrl")}
            value={url}
            error={urlError ?? undefined}
            onChange={(event) => setUrl(event.target.value)}
            placeholder="https://"
          />
          <DialogFooter>
            <Button variant="ghost" onClick={() => setImageOpen(false)}>
              {t("remove")}
            </Button>
            <Button onClick={applyImage}>{t("apply")}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
