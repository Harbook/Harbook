import {
  AlignmentType,
  Document,
  HeadingLevel,
  ImageRun,
  Packer,
  Paragraph,
  TextRun,
  TableOfContents,
  PageBreak,
  Footer,
  PageNumber,
  BorderStyle,
} from "docx";
import { createLogger } from "@/server/core/logger";
import type {
  ExportDocument,
  RenderOptions,
  TiptapNode,
} from "@/server/formatting/renderer.service";

const logger = createLogger("formatting:docx");

export interface DocxResult {
  buffer: Buffer;
  paragraphCount: number;
}

const HEADING_MAP: Record<number, (typeof HeadingLevel)[keyof typeof HeadingLevel]> = {
  1: HeadingLevel.HEADING_1,
  2: HeadingLevel.HEADING_2,
  3: HeadingLevel.HEADING_3,
};

interface RunStyle {
  bold?: boolean;
  italics?: boolean;
  underline?: boolean;
  strike?: boolean;
  code?: boolean;
  highlight?: boolean;
}

function collectRuns(node: TiptapNode, style: RunStyle, out: TextRun[]): void {
  if (node.type === "text") {
    out.push(
      new TextRun({
        text: node.text ?? "",
        bold: style.bold,
        italics: style.italics,
        strike: style.strike,
        underline: style.underline ? {} : undefined,
        font: style.code ? "Consolas" : undefined,
        shading: style.highlight ? { fill: "FFE9A8" } : undefined,
      }),
    );
    return;
  }
  if (node.type === "hardBreak") {
    out.push(new TextRun({ text: "", break: 1 }));
    return;
  }
  for (const child of node.content ?? []) collectRuns(child, style, out);
}

function marksToStyle(marks: TiptapNode["marks"], base: RunStyle): RunStyle {
  const next = { ...base };
  for (const mark of marks ?? []) {
    if (mark.type === "bold") next.bold = true;
    else if (mark.type === "italic") next.italics = true;
    else if (mark.type === "underline") next.underline = true;
    else if (mark.type === "strike") next.strike = true;
    else if (mark.type === "code") next.code = true;
    else if (mark.type === "highlight") next.highlight = true;
  }
  return next;
}

function inlineRuns(nodes: TiptapNode[] | undefined, base: RunStyle = {}): TextRun[] {
  const out: TextRun[] = [];
  for (const node of nodes ?? []) {
    const style = node.type === "text" ? marksToStyle(node.marks, base) : base;
    collectRuns(node, style, out);
  }
  return out.length ? out : [new TextRun({ text: "" })];
}

// ✅ NEW: Function to convert Tiptap JSON blocks to DOCX Paragraphs using the helpers above
function renderTiptapBlockToDocx(
  block: TiptapNode,
  rtl: boolean,
  bodySize: number,
  lineSpacing: number,
): Paragraph[] {
  const alignment = rtl ? AlignmentType.RIGHT : AlignmentType.LEFT;
  const paragraphs: Paragraph[] = [];

  if (block.type === "paragraph") {
    paragraphs.push(
      new Paragraph({
        bidirectional: rtl,
        alignment,
        spacing: { after: 140, line: lineSpacing },
        children: inlineRuns(block.content, {}),
      }),
    );
  } else if (block.type === "heading") {
    const raw = Number(block.attrs?.level);
    const level = Number.isInteger(raw) && raw >= 1 && raw <= 3 ? raw : 1;
    paragraphs.push(
      new Paragraph({
        heading: HEADING_MAP[level],
        bidirectional: rtl,
        alignment,
        spacing: { after: 200 },
        border:
          level === 1
            ? { bottom: { style: BorderStyle.SINGLE, size: 6, color: "D9D4C8", space: 6 } }
            : undefined,
        children: inlineRuns(block.content, { bold: true }),
      }),
    );
  } else if (block.type === "bulletList" || block.type === "orderedList") {
    // Simplified list handling for DOCX (nested lists require deeper recursion, this handles top-level)
    if (block.content) {
      for (const item of block.content) {
        if (item.type === "listItem" && item.content) {
          paragraphs.push(
            new Paragraph({
              bidirectional: rtl,
              alignment,
              spacing: { after: 140, line: lineSpacing },
              bullet: { level: 0 },
              children: inlineRuns(item.content, {}),
            }),
          );
        }
      }
    }
  } else if (block.type === "blockquote") {
    paragraphs.push(
      new Paragraph({
        bidirectional: rtl,
        alignment,
        spacing: { after: 140, line: lineSpacing },
        indent: { start: 720 }, // 0.5 inch indent
        children: inlineRuns(block.content, { italics: true }),
      }),
    );
  } else if (block.type === "codeBlock") {
    paragraphs.push(
      new Paragraph({
        bidirectional: false, // Code is always LTR
        alignment: AlignmentType.LEFT,
        spacing: { after: 140, line: lineSpacing },
        style: "Code",
        children: inlineRuns(block.content, { code: true }),
      }),
    );
  } else if (block.type === "horizontalRule") {
    paragraphs.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        children: [new TextRun({ text: "────────────────", color: "D9D4C8" })],
      }),
    );
  }

  return paragraphs;
}

async function fetchImage(
  url: string,
): Promise<{ data: Buffer; type: "png" | "jpg" | "gif" | "bmp" } | null> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15_000);
    const response = await fetch(url, { signal: controller.signal });
    clearTimeout(timer);
    if (!response.ok) return null;

    const mime = (response.headers.get("content-type") ?? "").split(";")[0]!.trim();
    const type =
      mime === "image/png"
        ? "png"
        : mime === "image/gif"
          ? "gif"
          : mime === "image/bmp"
            ? "bmp"
            : "jpg";
    const data = Buffer.from(await response.arrayBuffer());
    if (data.byteLength > 6 * 1024 * 1024) return null;
    return { data, type };
  } catch (error) {
    logger.warn({ err: error }, "DOCX image fetch failed — skipping image");
    return null;
  }
}

export async function renderDocx(
  document: ExportDocument,
  options: RenderOptions = {},
): Promise<DocxResult> {
  const rtl = /^(ar|he|fa|ur)/i.test(document.language);
  const bodySize = Math.round((options.fontSizePt ?? 11) * 2);
  const lineSpacing = Math.round((options.lineHeight ?? 1.6) * 240);
  const alignment = rtl ? AlignmentType.RIGHT : AlignmentType.LEFT;

  const children: (Paragraph | TableOfContents)[] = [];
  let paragraphCount = 0;

  // ---- Title page ----
  if (document.coverImageUrl) {
    const cover = await fetchImage(document.coverImageUrl);
    if (cover) {
      children.push(
        new Paragraph({
          alignment: AlignmentType.CENTER,
          children: [
            new ImageRun({
              data: cover.data,
              transformation: { width: 320, height: 480 },
              type: cover.type,
            }),
          ],
        }),
      );
      paragraphCount += 1;
    }
  }

  children.push(
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 480, after: 200 },
      children: [new TextRun({ text: document.title, bold: true, size: bodySize * 2.2 })],
    }),
  );
  paragraphCount += 1;

  if (document.subtitle) {
    children.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { after: 160 },
        children: [
          new TextRun({
            text: document.subtitle,
            italics: true,
            size: bodySize * 1.15,
            color: "5B5B66",
          }),
        ],
      }),
    );
    paragraphCount += 1;
  }

  children.push(
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 120 },
      children: [new TextRun({ text: document.author, size: bodySize * 1.05, color: "5B5B66" })],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 480 },
      children: [
        new TextRun({
          text: `${document.totalWords.toLocaleString("en")} words · ${document.readingMinutes} min read`,
          size: bodySize * 0.85,
          color: "8A8A94",
        }),
      ],
    }),
  );
  paragraphCount += 2;

  // ---- Table of contents ----
  if (options.includeToc !== false && document.chapters.length > 1) {
    children.push(
      new Paragraph({ children: [new PageBreak()] }),
      new Paragraph({
        heading: HeadingLevel.HEADING_1,
        bidirectional: rtl,
        alignment,
        children: [new TextRun({ text: rtl ? "المحتويات" : "Contents", bold: true })],
      }),
      new TableOfContents("Contents", { hyperlink: true, headingStyleRange: "1-3" }),
    );
    paragraphCount += 2;
  }

  // ---- Chapters (Using Rich Tiptap Parsing) ----
  for (const [chapterIndex, chapter] of document.chapters.entries()) {
    if (chapterIndex > 0 && options.chapterBreaks !== false) {
      children.push(new Paragraph({ children: [new PageBreak()] }));
    }

    // Chapter Title
    children.push(
      new Paragraph({
        heading: HeadingLevel.HEADING_1,
        bidirectional: rtl,
        alignment,
        spacing: { after: 200 },
        border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: "D9D4C8", space: 6 } },
        children: [new TextRun({ text: chapter.title, bold: true, size: bodySize * 1.6 })],
      }),
    );
    paragraphCount += 1;

    // Rich Content Rendering using inlineRuns and HEADING_MAP
    const tiptapDoc = chapter.content as { type: string; content?: TiptapNode[] };
    if (tiptapDoc && tiptapDoc.type === "doc" && tiptapDoc.content) {
      for (const block of tiptapDoc.content) {
        const docxParagraphs = renderTiptapBlockToDocx(block, rtl, bodySize, lineSpacing);
        children.push(...docxParagraphs);
        paragraphCount += docxParagraphs.length;
      }
    } else {
      // Fallback to plain text if Tiptap JSON is malformed
      const blocks = chapter.text.split(/\n{2,}/).filter((block) => block.trim());
      for (const block of blocks) {
        children.push(
          new Paragraph({
            bidirectional: rtl,
            alignment,
            spacing: { after: 140, line: lineSpacing },
            children: [new TextRun({ text: block.trim(), size: bodySize })],
          }),
        );
        paragraphCount += 1;
      }
    }
  }

  const doc = new Document({
    creator: document.author,
    title: document.title,
    description: document.description ?? undefined,
    customProperties: [{ name: "Publisher", value: "Harbook" }],
    styles: {
      default: {
        document: {
          run: { size: bodySize, font: options.fontFamily === "sans" ? "Calibri" : "Cambria" },
        },
      },
    },
    sections: [
      {
        properties: {
          page: { size: { width: 8391, height: 11906 } }, // A5 in twips
        },
        footers: {
          default: new Footer({
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                children: [
                  new TextRun({ children: [PageNumber.CURRENT], size: 18, color: "8A8A94" }),
                ],
              }),
            ],
          }),
        },
        children,
      },
    ],
  });

  const buffer = await Packer.toBuffer(doc);
  return { buffer: Buffer.from(buffer), paragraphCount };
}
