"use client";

import { useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { AtSign } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { useMentionables } from "@/hooks/use-collaboration-discussions";

export interface MentionTextareaProps {
  workspaceId: string;
  value: string;
  onChange(value: string): void;
  label?: string;
  hint?: string;
  rows?: number;
  placeholder?: string;
  autoFocus?: boolean;
}

/** Detects "@partial" immediately before the caret. */
function activeQuery(value: string, caret: number): string | null {
  const before = value.slice(0, caret);
  const match = /(^|[^\w@])@([a-z0-9_]{0,30})$/i.exec(before);
  return match ? (match[2] ?? "").toLowerCase() : null;
}

export function MentionTextarea({
  workspaceId,
  value,
  onChange,
  label,
  hint,
  rows = 3,
  placeholder,
  autoFocus,
}: MentionTextareaProps) {
  const t = useTranslations("collaboration");
  const ref = useRef<HTMLTextAreaElement>(null);
  const [query, setQuery] = useState<string | null>(null);
  const [active, setActive] = useState(0);

  const suggestions = useMentionables(workspaceId, query ?? "", query !== null);
  const members = suggestions.data?.members ?? [];
  const allowEveryone = suggestions.data?.allowEveryone ?? false;
  const options = [
    ...(allowEveryone && (!query || "all".startsWith(query))
      ? [{ id: "all", username: "all", name: t("mentions.everyone"), avatarUrl: null, role: "" }]
      : []),
    ...members,
  ];

  const sync = (next: string, caret: number) => {
    onChange(next);
    const q = activeQuery(next, caret);
    setQuery(q);
    setActive(0);
  };

  const pick = (username: string) => {
    const element = ref.current;
    const caret = element?.selectionStart ?? value.length;
    const before = value.slice(0, caret).replace(/@([a-z0-9_]{0,30})$/i, `@${username} `);
    const next = before + value.slice(caret);
    onChange(next);
    setQuery(null);
    requestAnimationFrame(() => {
      element?.focus();
      element?.setSelectionRange(before.length, before.length);
    });
  };

  return (
    <div className="relative space-y-1.5">
      <Textarea
        ref={ref}
        label={label}
        hint={hint ?? t("mentions.hint")}
        rows={rows}
        value={value}
        placeholder={placeholder}
        autoFocus={autoFocus}
        onChange={(event) => sync(event.target.value, event.target.selectionStart ?? 0)}
        onClick={(event) => setQuery(activeQuery(value, event.currentTarget.selectionStart ?? 0))}
        onBlur={() => window.setTimeout(() => setQuery(null), 150)}
        onKeyDown={(event) => {
          if (query === null || options.length === 0) return;
          if (event.key === "ArrowDown") {
            event.preventDefault();
            setActive((index) => (index + 1) % options.length);
          } else if (event.key === "ArrowUp") {
            event.preventDefault();
            setActive((index) => (index - 1 + options.length) % options.length);
          } else if (event.key === "Enter" && !event.shiftKey) {
            event.preventDefault();
            const option = options[active];
            if (option) pick(option.username);
          } else if (event.key === "Escape") {
            event.preventDefault();
            setQuery(null);
          }
        }}
      />

      {query !== null && options.length > 0 && (
        <ul
          role="listbox"
          aria-label={t("mentions.suggestions")}
          className="absolute inset-x-0 top-full z-30 mt-1 max-h-56 overflow-y-auto rounded-md border bg-popover p-1 shadow-lg"
        >
          {options.map((option, index) => (
            <li key={option.id}>
              <button
                type="button"
                role="option"
                aria-selected={index === active}
                onMouseEnter={() => setActive(index)}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => pick(option.username)}
                className={cn(
                  "flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-start text-sm",
                  index === active ? "bg-accent text-accent-foreground" : "hover:bg-accent",
                )}
              >
                {option.username === "all" ? (
                  <AtSign className="amber-text h-4 w-4" aria-hidden="true" />
                ) : (
                  <Avatar src={option.avatarUrl} name={option.name ?? option.username} size="xs" />
                )}
                <span className="min-w-0 flex-1 truncate">
                  {option.name ?? option.username}
                  <span className="ms-1 text-xs text-muted-foreground">@{option.username}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
