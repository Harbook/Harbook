import { badRequest } from "@/server/core/errors";

/**
 * Tiptap document utilities: validation, sanitization and plain-text extraction.
 * The allowlist mirrors the extensions installed in the editor, so unknown or
 * dangerous nodes/attributes never reach the database or the public renderer.
 */

const ALLOWED_NODES = new Set([
  "doc",
  "paragraph",
  "text",
  "heading",
  "bulletList",
  "orderedList",
  "listItem",
  "blockquote",
  "codeBlock",
  "horizontalRule",
  "hardBreak",
  "image",
]);

const ALLOWED_MARKS = new Set([
  "bold",
  "italic",
  "strike",
  "code",
  "underline",
  "link",
  "highlight",
]);

const BLOCK_NODES = new Set([
  "paragraph",
  "heading",
  "blockquote",
  "codeBlock",
  "listItem",
  "horizontalRule",
]);

const MAX_DEPTH = 64;
const MAX_NODES = 20_000;
const MAX_TEXT_LENGTH = 2_000_000;

export interface TiptapNode {
  type: string;
  text?: string;
  attrs?: Record<string, unknown>;
  marks?: Array<{ type: string; attrs?: Record<string, unknown> }>;
  content?: TiptapNode[];
}

export interface ProcessedDocument {
  content: TiptapNode;
  contentText: string;
  wordCount: number;
}

export function createEmptyDocument(): TiptapNode {
  return { type: "doc", content: [{ type: "paragraph" }] };
}

export function countWords(text: string): number {
  const trimmed = text.trim();
  return trimmed ? trimmed.split(/\s+/).length : 0;
}

function safeUrl(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("/") || trimmed.startsWith("#")) return trimmed;
  try {
    const url = new URL(trimmed);
    return ["http:", "https:", "mailto:"].includes(url.protocol) ? url.toString() : null;
  } catch {
    return null;
  }
}

function sanitizeAttrs(type: string, attrs: unknown): Record<string, unknown> | undefined {
  if (!attrs || typeof attrs !== "object") return undefined;
  const input = attrs as Record<string, unknown>;
  const output: Record<string, unknown> = {};

  if (type === "heading") {
    const level = Number(input.level);
    output.level = Number.isInteger(level) && level >= 1 && level <= 6 ? level : 2;
  }
  if (type === "paragraph" || type === "heading") {
    const align = input.textAlign;
    if (align === "left" || align === "center" || align === "right" || align === "justify") {
      output.textAlign = align;
    }
  }
  if (type === "image") {
    const src = safeUrl(input.src);
    if (src) output.src = src;
    if (typeof input.alt === "string") output.alt = input.alt.slice(0, 300);
    if (typeof input.title === "string") output.title = input.title.slice(0, 300);
  }
  if (type === "orderedList") {
    const start = Number(input.start);
    if (Number.isInteger(start) && start >= 0 && start <= 100_000) output.start = start;
  }

  return Object.keys(output).length > 0 ? output : undefined;
}

function sanitizeMarks(marks: unknown): TiptapNode["marks"] {
  if (!Array.isArray(marks)) return undefined;
  const result: NonNullable<TiptapNode["marks"]> = [];

  for (const raw of marks) {
    if (!raw || typeof raw !== "object") continue;
    const mark = raw as { type?: unknown; attrs?: unknown };
    if (typeof mark.type !== "string" || !ALLOWED_MARKS.has(mark.type)) continue;

    if (mark.type === "link") {
      const attrs = (mark.attrs ?? {}) as Record<string, unknown>;
      const href = safeUrl(attrs.href);
      if (!href) continue;
      result.push({
        type: "link",
        attrs: { href, target: "_blank", rel: "noopener noreferrer nofollow" },
      });
      continue;
    }

    if (mark.type === "highlight") {
      const attrs = (mark.attrs ?? {}) as Record<string, unknown>;
      const color =
        typeof attrs.color === "string" && /^#[0-9a-fA-F]{3,8}$/.test(attrs.color)
          ? attrs.color
          : undefined;
      result.push(color ? { type: "highlight", attrs: { color } } : { type: "highlight" });
      continue;
    }

    result.push({ type: mark.type });
  }

  return result.length > 0 ? result : undefined;
}

function sanitizeNode(raw: unknown, depth: number, budget: { nodes: number }): TiptapNode | null {
  if (depth > MAX_DEPTH || budget.nodes >= MAX_NODES) return null;
  if (!raw || typeof raw !== "object") return null;

  const node = raw as TiptapNode;
  if (typeof node.type !== "string" || !ALLOWED_NODES.has(node.type)) return null;
  budget.nodes += 1;

  if (node.type === "text") {
    if (typeof node.text !== "string" || node.text.length === 0) return null;
    const marks = sanitizeMarks(node.marks);
    return { type: "text", text: node.text.slice(0, MAX_TEXT_LENGTH), ...(marks ? { marks } : {}) };
  }

  if (node.type === "image") {
    const attrs = sanitizeAttrs("image", node.attrs);
    if (!attrs?.src) return null;
    return { type: "image", attrs };
  }

  const attrs = sanitizeAttrs(node.type, node.attrs);
  const children = Array.isArray(node.content)
    ? node.content
        .map((child) => sanitizeNode(child, depth + 1, budget))
        .filter((child): child is TiptapNode => child !== null)
    : [];

  return {
    type: node.type,
    ...(attrs ? { attrs } : {}),
    ...(children.length > 0 ? { content: children } : {}),
  };
}

function extractText(node: TiptapNode, parts: string[]): void {
  if (node.type === "text" && node.text) {
    parts.push(node.text);
    return;
  }
  if (node.type === "hardBreak") {
    parts.push("\n");
    return;
  }
  if (node.type === "horizontalRule") {
    parts.push("\n\n");
    return;
  }

  for (const child of node.content ?? []) extractText(child, parts);

  if (BLOCK_NODES.has(node.type)) parts.push("\n\n");
}

/** Validates + sanitizes an incoming document and derives text/word count. */
export function processDocument(input: unknown): ProcessedDocument {
  const budget = { nodes: 0 };
  const root = sanitizeNode(input, 0, budget);

  if (!root || root.type !== "doc") {
    throw badRequest("Invalid editor document", { field: "content" });
  }

  const content: TiptapNode = root.content?.length ? root : createEmptyDocument();
  const parts: string[] = [];
  extractText(content, parts);

  const contentText = parts
    .join("")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, MAX_TEXT_LENGTH);

  return { content, contentText, wordCount: countWords(contentText) };
}
