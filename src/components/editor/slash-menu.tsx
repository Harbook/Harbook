"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { Editor } from "@tiptap/react";
import { useTranslations } from "next-intl";
import {
  Code2,
  Heading1,
  Heading2,
  Heading3,
  List,
  ListOrdered,
  Minus,
  Quote,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";

interface Range {
  from: number;
  to: number;
}

interface Command {
  key: string;
  label: string;
  icon: LucideIcon;
  run(editor: Editor, range: Range): void;
}

export interface SlashMenuProps {
  editor: Editor | null;
}

export function SlashMenu({ editor }: SlashMenuProps) {
  const t = useTranslations("editor");
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [range, setRange] = useState<Range | null>(null);
  const [position, setPosition] = useState({ left: 0, top: 0 });
  const [activeIndex, setActiveIndex] = useState(0);

  const commands = useMemo<Command[]>(
    () => [
      {
        key: "heading1",
        label: t("heading1"),
        icon: Heading1,
        run: (e, r) => e.chain().focus().deleteRange(r).toggleHeading({ level: 1 }).run(),
      },
      {
        key: "heading2",
        label: t("heading2"),
        icon: Heading2,
        run: (e, r) => e.chain().focus().deleteRange(r).toggleHeading({ level: 2 }).run(),
      },
      {
        key: "heading3",
        label: t("heading3"),
        icon: Heading3,
        run: (e, r) => e.chain().focus().deleteRange(r).toggleHeading({ level: 3 }).run(),
      },
      {
        key: "bulletList",
        label: t("bulletList"),
        icon: List,
        run: (e, r) => e.chain().focus().deleteRange(r).toggleBulletList().run(),
      },
      {
        key: "orderedList",
        label: t("orderedList"),
        icon: ListOrdered,
        run: (e, r) => e.chain().focus().deleteRange(r).toggleOrderedList().run(),
      },
      {
        key: "quote",
        label: t("quote"),
        icon: Quote,
        run: (e, r) => e.chain().focus().deleteRange(r).toggleBlockquote().run(),
      },
      {
        key: "codeBlock",
        label: t("codeBlock"),
        icon: Code2,
        run: (e, r) => e.chain().focus().deleteRange(r).toggleCodeBlock().run(),
      },
      {
        key: "divider",
        label: t("divider"),
        icon: Minus,
        run: (e, r) => e.chain().focus().deleteRange(r).setHorizontalRule().run(),
      },
    ],
    [t],
  );

  const filtered = useMemo(() => {
    const q = query.toLowerCase();
    return q
      ? commands.filter((c) => c.key.toLowerCase().includes(q) || c.label.toLowerCase().includes(q))
      : commands;
  }, [commands, query]);

  const close = useCallback(() => {
    setOpen(false);
    setQuery("");
    setRange(null);
    setActiveIndex(0);
  }, []);

  const apply = useCallback(
    (command: Command) => {
      if (!editor || !range) return;
      command.run(editor, range);
      close();
    },
    [editor, range, close],
  );

  useEffect(() => {
    if (!editor) return;

    const detect = () => {
      if (!editor.isEditable) return close();
      const { state, view } = editor;
      const { $from, empty } = state.selection;
      if (!empty) return close();

      const textBefore = $from.parent.textContent.slice(0, $from.parentOffset);
      const match = /\/([\w-]*)$/.exec(textBefore);
      if (!match) return close();

      const slashIndex = textBefore.length - match[0].length;
      const charBefore = slashIndex > 0 ? textBefore[slashIndex - 1] : "";
      if (charBefore && !/\s/.test(charBefore)) return close();

      const from = $from.pos - match[0].length;
      const coords = view.coordsAtPos($from.pos);
      setRange({ from, to: $from.pos });
      setQuery(match[1] ?? "");
      setPosition({
        left: Math.min(coords.left, window.innerWidth - 280),
        top: Math.min(coords.bottom + 8, window.innerHeight - 320),
      });
      setActiveIndex(0);
      setOpen(true);
    };

    editor.on("update", detect);
    editor.on("selectionUpdate", detect);
    return () => {
      editor.off("update", detect);
      editor.off("selectionUpdate", detect);
    };
  }, [editor, close]);

  useEffect(() => {
    if (!open) return;

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        close();
        return;
      }
      if (filtered.length === 0) return;

      if (event.key === "ArrowDown") {
        event.preventDefault();
        setActiveIndex((index) => (index + 1) % filtered.length);
      } else if (event.key === "ArrowUp") {
        event.preventDefault();
        setActiveIndex((index) => (index - 1 + filtered.length) % filtered.length);
      } else if (event.key === "Enter") {
        event.preventDefault();
        const command = filtered[activeIndex];
        if (command) apply(command);
      }
    };

    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [open, filtered, activeIndex, apply, close]);

  if (!open || filtered.length === 0) return null;

  return (
    <div
      role="listbox"
      aria-label={t("placeholder")}
      className="fixed z-50 w-64 overflow-hidden rounded-md border bg-popover p-1 text-popover-foreground shadow-lg"
      style={{ left: position.left, top: position.top }}
      onMouseDown={(event) => event.preventDefault()}
    >
      {filtered.map((command, index) => {
        const Icon = command.icon;
        return (
          <button
            key={command.key}
            type="button"
            role="option"
            aria-selected={index === activeIndex}
            className={cn(
              "flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-start text-sm",
              index === activeIndex ? "bg-accent text-accent-foreground" : "hover:bg-accent",
            )}
            onMouseEnter={() => setActiveIndex(index)}
            onClick={() => apply(command)}
          >
            <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
            {command.label}
          </button>
        );
      })}
    </div>
  );
}
