import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * Renders the sanitized Tiptap document produced by document.service.
 * Node/mark coverage mirrors the server allowlist exactly, so nothing
 * untrusted can reach the DOM and the output is fully server-rendered.
 */

interface TiptapMark {
  type?: string;
  attrs?: Record<string, unknown>;
}

interface TiptapNode {
  type?: string;
  text?: string;
  attrs?: Record<string, unknown>;
  marks?: TiptapMark[];
  content?: TiptapNode[];
}

function safeHref(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (trimmed.startsWith("/") || trimmed.startsWith("#")) return trimmed;
  try {
    const url = new URL(trimmed);
    return ["http:", "https:", "mailto:"].includes(url.protocol) ? url.toString() : null;
  } catch {
    return null;
  }
}

function applyMarks(text: string, marks: TiptapMark[] | undefined, key: string): ReactNode {
  if (!marks?.length) return text;

  return marks.reduce<ReactNode>((node, mark, index) => {
    const markKey = `${key}-m${index}`;
    switch (mark.type) {
      case "bold":
        return <strong key={markKey}>{node}</strong>;
      case "italic":
        return <em key={markKey}>{node}</em>;
      case "underline":
        return <u key={markKey}>{node}</u>;
      case "strike":
        return <s key={markKey}>{node}</s>;
      case "code":
        return <code key={markKey}>{node}</code>;
      case "highlight": {
        const color = typeof mark.attrs?.color === "string" ? mark.attrs.color : undefined;
        return (
          <mark key={markKey} style={color ? { backgroundColor: color } : undefined}>
            {node}
          </mark>
        );
      }
      case "link": {
        const href = safeHref(mark.attrs?.href);
        if (!href) return node;
        return (
          <a key={markKey} href={href} target="_blank" rel="noopener noreferrer nofollow">
            {node}
          </a>
        );
      }
      default:
        return node;
    }
  }, text);
}

function alignClass(attrs: Record<string, unknown> | undefined): string | undefined {
  const align = attrs?.textAlign;
  if (align === "center") return "text-center";
  if (align === "right") return "text-end";
  if (align === "justify") return "text-justify";
  return undefined;
}

function renderNodes(nodes: TiptapNode[] | undefined, keyPrefix: string): ReactNode[] {
  if (!Array.isArray(nodes)) return [];

  return nodes.map((node, index) => {
    const key = `${keyPrefix}-${index}`;
    const children = renderNodes(node.content, key);

    switch (node.type) {
      case "text":
        return <span key={key}>{applyMarks(node.text ?? "", node.marks, key)}</span>;

      case "hardBreak":
        return <br key={key} />;

      case "paragraph":
        return (
          <p key={key} className={alignClass(node.attrs)}>
            {children.length ? children : <br />}
          </p>
        );

      case "heading": {
        const raw = Number(node.attrs?.level);
        const level = Number.isInteger(raw) && raw >= 1 && raw <= 3 ? raw : 2;
        const className = alignClass(node.attrs);
        if (level === 1)
          return (
            <h1 key={key} className={className}>
              {children}
            </h1>
          );
        if (level === 3)
          return (
            <h3 key={key} className={className}>
              {children}
            </h3>
          );
        return (
          <h2 key={key} className={className}>
            {children}
          </h2>
        );
      }

      case "bulletList":
        return <ul key={key}>{children}</ul>;

      case "orderedList": {
        const start = Number(node.attrs?.start);
        return (
          <ol key={key} start={Number.isInteger(start) && start > 1 ? start : undefined}>
            {children}
          </ol>
        );
      }

      case "listItem":
        return <li key={key}>{children}</li>;

      case "blockquote":
        return <blockquote key={key}>{children}</blockquote>;

      case "codeBlock":
        return (
          <pre key={key}>
            <code>{children}</code>
          </pre>
        );

      case "horizontalRule":
        return <hr key={key} />;

      case "image": {
        const src = safeHref(node.attrs?.src);
        if (!src) return null;
        const alt = typeof node.attrs?.alt === "string" ? node.attrs.alt : "";
        const title = typeof node.attrs?.title === "string" ? node.attrs.title : undefined;
        return (
          // eslint-disable-next-line @next/next/no-img-element
          <img key={key} src={src} alt={alt} title={title} loading="lazy" className="w-full" />
        );
      }

      case "doc":
        return <div key={key}>{children}</div>;

      default:
        return children.length ? <div key={key}>{children}</div> : null;
    }
  });
}

export interface ArticleContentProps {
  content: unknown;
  dropCap?: boolean;
  className?: string;
}

export function ArticleContent({ content, dropCap = false, className }: ArticleContentProps) {
  const document = (content ?? { type: "doc", content: [] }) as TiptapNode;
  const rendered = renderNodes(document.content, "n");

  if (rendered.length === 0) return null;

  return <div className={cn("content-prose", dropCap && "drop-cap", className)}>{rendered}</div>;
}
