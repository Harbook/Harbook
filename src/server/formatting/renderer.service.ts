import { prisma } from "@/server/database/prisma";
import { badRequest, notFound } from "@/server/core/errors";
import { readingTimeMinutes } from "@/lib/format";

/**
 * Turns stored Tiptap documents into a neutral export model, then into the
 * semantic HTML used by PDF and EPUB renderers.
 *
 * The node/mark allowlist mirrors document.service exactly, so exported files
 * can never contain markup that the editor itself would reject.
 */

export interface TiptapNode {
  type?: string;
  text?: string;
  attrs?: Record<string, unknown>;
  marks?: Array<{ type?: string; attrs?: Record<string, unknown> }>;
  content?: TiptapNode[];
}

export interface ExportChapter {
  title: string;
  html: string;
  text: string;
  content: unknown;
  wordCount: number;
}

export interface ExportDocument {
  title: string;
  subtitle: string | null;
  author: string;
  language: string;
  description: string | null;
  coverImageUrl: string | null;
  chapters: ExportChapter[];
  totalWords: number;
  readingMinutes: number;
  generatedAt: string;
}

export interface RenderOptions {
  fontSizePt?: number;
  lineHeight?: number;
  fontFamily?: "serif" | "sans" | "mono";
  includeToc?: boolean;
  chapterBreaks?: boolean;
  hyphenate?: boolean;
}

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

// const ALLOWED_MARKS = new Set(["bold", "italic", "strike", "code", "underline", "link", "highlight"]);

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function safeUrl(value: unknown): string | null {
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

function renderMarks(text: string, marks: TiptapNode["marks"]): string {
  let html = escapeHtml(text);
  if (!marks?.length) return html;

  for (const mark of marks) {
    switch (mark.type) {
      case "bold":
        html = `<strong>${html}</strong>`;
        break;
      case "italic":
        html = `<em>${html}</em>`;
        break;
      case "underline":
        html = `<u>${html}</u>`;
        break;
      case "strike":
        html = `<s>${html}</s>`;
        break;
      case "code":
        html = `<code>${html}</code>`;
        break;
      case "highlight":
        html = `<mark>${html}</mark>`;
        break;
      case "link": {
        const href = safeUrl(mark.attrs?.href);
        if (href) html = `<a href="${escapeHtml(href)}">${html}</a>`;
        break;
      }
      default:
        break;
    }
  }
  return html;
}

function alignAttr(attrs: Record<string, unknown> | undefined): string {
  const align = attrs?.textAlign;
  if (align === "center" || align === "right" || align === "justify") {
    return ` style="text-align:${align}"`;
  }
  return "";
}

export function tiptapToHtml(document: unknown): string {
  const root = (document ?? { type: "doc", content: [] }) as TiptapNode;

  const walk = (nodes: TiptapNode[] | undefined): string => {
    if (!Array.isArray(nodes)) return "";

    return nodes
      .map((node) => {
        if (!node.type || !ALLOWED_NODES.has(node.type)) return "";
        const inner = walk(node.content);

        switch (node.type) {
          case "text":
            return renderMarks(node.text ?? "", node.marks);
          case "hardBreak":
            return "<br/>";
          case "horizontalRule":
            return "<hr/>";
          case "paragraph":
            return `<p${alignAttr(node.attrs)}>${inner || "<br/>"}</p>`;
          case "heading": {
            const raw = Number(node.attrs?.level);
            const level = Number.isInteger(raw) && raw >= 1 && raw <= 3 ? raw : 2;
            return `<h${level}${alignAttr(node.attrs)}>${inner}</h${level}>`;
          }
          case "bulletList":
            return `<ul>${inner}</ul>`;
          case "orderedList": {
            const start = Number(node.attrs?.start);
            const attr = Number.isInteger(start) && start > 1 ? ` start="${start}"` : "";
            return `<ol${attr}>${inner}</ol>`;
          }
          case "listItem":
            return `<li>${inner}</li>`;
          case "blockquote":
            return `<blockquote>${inner}</blockquote>`;
          case "codeBlock":
            return `<pre><code>${inner}</code></pre>`;
          case "image": {
            const src = safeUrl(node.attrs?.src);
            if (!src) return "";
            const alt = typeof node.attrs?.alt === "string" ? node.attrs.alt : "";
            return `<figure><img src="${escapeHtml(src)}" alt="${escapeHtml(alt)}"/></figure>`;
          }
          case "doc":
            return inner;
          default:
            return inner;
        }
      })
      .join("\n");
  };

  return walk(root.content);
}

export function tiptapToText(document: unknown): string {
  const root = (document ?? { type: "doc", content: [] }) as TiptapNode;
  const parts: string[] = [];

  const walk = (node: TiptapNode): void => {
    if (node.type === "text" && node.text) {
      parts.push(node.text);
      return;
    }
    if (node.type === "hardBreak") {
      parts.push("\n");
      return;
    }
    for (const child of node.content ?? []) walk(child);
    if (
      node.type === "paragraph" ||
      node.type === "heading" ||
      node.type === "listItem" ||
      node.type === "blockquote" ||
      node.type === "codeBlock"
    ) {
      parts.push("\n\n");
    }
  };

  walk(root);
  return parts
    .join("")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function countWords(text: string): number {
  const trimmed = text.trim();
  return trimmed ? trimmed.split(/\s+/).length : 0;
}

/** Builds the export model from a draft, a published article, or a whole book. */
export async function buildExportDocument(
  sourceType: "DRAFT" | "ARTICLE" | "BOOK",
  sourceId: string,
  userId: string,
): Promise<ExportDocument> {
  if (sourceType === "DRAFT") {
    const draft = await prisma.draft.findUnique({
      where: { id: sourceId },
      include: { author: { select: { id: true, name: true, username: true, locale: true } } },
    });
    if (!draft || draft.deletedAt) throw notFound("Draft not found");
    if (draft.authorId !== userId) throw badRequest("You can only export your own drafts.");

    const html = tiptapToHtml(draft.content);
    const text = draft.contentText || tiptapToText(draft.content);
    const words = countWords(text);

    return {
      title: draft.title,
      subtitle: null,
      author: draft.author.name ?? draft.author.username,
      language: draft.author.locale ?? "en",
      description: draft.excerpt,
      coverImageUrl: draft.coverImageUrl,
      chapters: [{ title: draft.title, html, text, content: draft.content, wordCount: words }],
      totalWords: words,
      readingMinutes: readingTimeMinutes(words),
      generatedAt: new Date().toISOString(),
    };
  }

  if (sourceType === "ARTICLE") {
    const article = await prisma.article.findUnique({
      where: { id: sourceId },
      include: { author: { select: { id: true, name: true, username: true, locale: true } } },
    });
    if (!article) throw notFound("Article not found");
    if (article.authorId !== userId) throw badRequest("You can only export your own articles.");

    const html = tiptapToHtml(article.content);
    const text = article.contentText || tiptapToText(article.content);
    const words = countWords(text);

    return {
      title: article.title,
      subtitle: null,
      author: article.author.name ?? article.author.username,
      language: article.author.locale ?? "en",
      description: article.excerpt,
      coverImageUrl: article.coverImageUrl,
      chapters: [{ title: article.title, html, text, content: article.content, wordCount: words }],
      totalWords: words,
      readingMinutes: readingTimeMinutes(words),
      generatedAt: new Date().toISOString(),
    };
  }

  const book = await prisma.book.findUnique({
    where: { id: sourceId },
    include: {
      author: { select: { id: true, name: true, username: true, locale: true } },
      chapters: { orderBy: { orderIndex: "asc" } },
    },
  });
  if (!book) throw notFound("Book not found");
  if (book.authorId !== userId) throw badRequest("You can only export your own books.");
  if (book.chapters.length === 0) throw badRequest("This book has no chapters to export.");

  const chapters: ExportChapter[] = book.chapters.map((chapter) => {
    const text = chapter.contentText || tiptapToText(chapter.content);
    return {
      title: chapter.title,
      html: tiptapToHtml(chapter.content),
      content: chapter.content,
      text,
      wordCount: countWords(text),
    };
  });

  const totalWords = chapters.reduce((sum, chapter) => sum + chapter.wordCount, 0);

  return {
    title: book.title,
    subtitle: book.subtitle,
    author: book.author.name ?? book.author.username,
    language: book.language || book.author.locale || "en",
    description: book.description,
    coverImageUrl: book.coverImageUrl,
    chapters,
    totalWords,
    readingMinutes: readingTimeMinutes(totalWords),
    generatedAt: new Date().toISOString(),
  };
}

const FONT_STACKS: Record<NonNullable<RenderOptions["fontFamily"]>, string> = {
  serif:
    '"Iowan Old Style", "Palatino Linotype", "Book Antiqua", Georgia, "Amiri", "Noto Naskh Arabic", serif',
  sans: '"Inter", "Helvetica Neue", Arial, "Noto Sans Arabic", "IBM Plex Sans Arabic", sans-serif',
  mono: '"JetBrains Mono", "SFMono-Regular", Menlo, Consolas, monospace',
};

/** Print stylesheet shared by WeasyPrint and the EPUB reader. */
export function buildStylesheet(options: RenderOptions = {}): string {
  const fontSize = options.fontSizePt ?? 11;
  const lineHeight = options.lineHeight ?? 1.65;
  const family = FONT_STACKS[options.fontFamily ?? "serif"];
  const hyphens = options.hyphenate === false ? "manual" : "auto";

  return `
:root { --ink:#1b1b1f; --muted:#5b5b66; --rule:#d9d4c8; --accent:#3b3f8f; }
* { box-sizing: border-box; }
body {
  font-family: ${family};
  font-size: ${fontSize}pt;
  line-height: ${lineHeight};
  color: var(--ink);
  hyphens: ${hyphens};
  -webkit-hyphens: ${hyphens};
  text-align: start;
  orphans: 3;
  widows: 3;
}
h1,h2,h3 { line-height:1.22; page-break-after:avoid; break-after:avoid; font-weight:700; }
h1 { font-size:1.9em; margin:0 0 .5em; }
h2 { font-size:1.35em; margin:1.6em 0 .5em; }
h3 { font-size:1.12em; margin:1.3em 0 .4em; }
p { margin:0 0 .75em; text-indent:0; }
blockquote {
  margin:1.1em 0; padding:.5em 1em;
  border-inline-start:3px solid var(--accent);
  background:rgba(59,63,143,.05); font-style:italic;
}
pre { background:#f4f1ea; padding:.7em .9em; border-radius:4px; overflow-wrap:break-word; white-space:pre-wrap; font-size:.86em; }
code { font-family:${FONT_STACKS.mono}; font-size:.9em; }
mark { background:#ffe9a8; padding:0 .12em; }
hr { border:0; height:1px; background:var(--rule); margin:1.8em 0; }
ul,ol { margin:0 0 .8em; padding-inline-start:1.4em; }
li { margin-bottom:.3em; }
figure { margin:1.2em 0; page-break-inside:avoid; break-inside:avoid; }
img { max-width:100%; height:auto; }
a { color:var(--accent); text-decoration:none; }
.cover-page { text-align:center; page-break-after:always; break-after:page; padding-top:18%; }
.cover-page img { max-height:62%; }
.cover-title { font-size:2.3em; margin:.6em 0 .2em; }
.cover-author { color:var(--muted); font-size:1.05em; }
.toc { page-break-after:always; break-after:page; }
.toc h2 { margin-top:0; }
.toc ol { list-style:none; padding-inline-start:0; counter-reset:toc; }
.toc li { counter-increment:toc; margin-bottom:.45em; border-bottom:1px dotted var(--rule); padding-bottom:.3em; }
.toc li::before { content:counter(toc) ". "; color:var(--muted); }
.chapter { ${options.chapterBreaks === false ? "" : "page-break-before:always; break-before:page;"} }
.chapter:first-of-type { page-break-before:auto; break-before:auto; }
.chapter-title { border-bottom:1px solid var(--rule); padding-bottom:.3em; }
.meta { color:var(--muted); font-size:.85em; }
`.trim();
}

/** Full standalone HTML document (WeasyPrint input / printable preview). */
export function buildHtmlDocument(document: ExportDocument, options: RenderOptions = {}): string {
  const dir = /^(ar|he|fa|ur)/i.test(document.language) ? "rtl" : "ltr";
  const includeCover = Boolean(document.coverImageUrl);
  const includeToc = options.includeToc !== false && document.chapters.length > 1;

  const cover = includeCover
    ? `<section class="cover-page">
         <img src="${escapeHtml(document.coverImageUrl!)}" alt=""/>
         <h1 class="cover-title">${escapeHtml(document.title)}</h1>
         ${document.subtitle ? `<p class="cover-author">${escapeHtml(document.subtitle)}</p>` : ""}
         <p class="cover-author">${escapeHtml(document.author)}</p>
       </section>`
    : `<section class="cover-page">
         <h1 class="cover-title">${escapeHtml(document.title)}</h1>
         ${document.subtitle ? `<p class="cover-author">${escapeHtml(document.subtitle)}</p>` : ""}
         <p class="cover-author">${escapeHtml(document.author)}</p>
         <p class="meta">${document.totalWords.toLocaleString("en")} words · ${document.readingMinutes} min</p>
       </section>`;

  const toc = includeToc
    ? `<nav class="toc"><h2>${dir === "rtl" ? "المحتويات" : "Contents"}</h2><ol>${document.chapters
        .map(
          (chapter, index) =>
            `<li><a href="#ch-${index + 1}">${escapeHtml(chapter.title)}</a></li>`,
        )
        .join("")}</ol></nav>`
    : "";

  const body = document.chapters
    .map(
      (chapter, index) =>
        `<section class="chapter" id="ch-${index + 1}">
           <h1 class="chapter-title">${escapeHtml(chapter.title)}</h1>
           ${chapter.html}
         </section>`,
    )
    .join("\n");

  return `<!DOCTYPE html>
<html lang="${escapeHtml(document.language)}" dir="${dir}">
<head>
<meta charset="utf-8"/>
<title>${escapeHtml(document.title)}</title>
<meta name="author" content="${escapeHtml(document.author)}"/>
${document.description ? `<meta name="description" content="${escapeHtml(document.description)}"/>` : ""}
<style>${buildStylesheet(options)}</style>
</head>
<body>
${cover}
${toc}
${body}
</body>
</html>`;
}

/** Detects scripts the built-in pdf-lib fonts cannot shape. */
export function requiresComplexShaping(text: string): boolean {
  return /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF\u0900-\u097F\u3040-\u30FF\u4E00-\u9FFF\uAC00-\uD7AF]/.test(
    text,
  );
}
