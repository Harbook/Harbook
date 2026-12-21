import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { env } from "@/config/env";
import { badRequest, serviceUnavailable } from "@/server/core/errors";
import { createLogger } from "@/server/core/logger";
import {
  buildHtmlDocument,
  requiresComplexShaping,
  type ExportDocument,
  type RenderOptions,
} from "@/server/formatting/renderer.service";

const logger = createLogger("formatting:pdf");

/**
 * PDF pipeline.
 *
 * Primary: external WeasyPrint service (WEASYPRINT_BASE_URL). Full CSS paged
 * media, Arabic shaping, embedded Noto/Amiri fonts, running footers.
 *   POST {base}/render   → application/pdf + x-page-count
 *   GET  {base}/health   → { ok, engine, version }
 *
 * Fallback: in-process pdf-lib for Latin scripts, so exports work even when the
 * render service is asleep. Complex scripts are refused with a clear message
 * rather than emitting empty glyph boxes.
 */

const PAGE_SIZES_PT: Record<string, [number, number]> = {
  A4: [595.28, 841.89],
  A5: [419.53, 595.28],
  LETTER: [612, 792],
  LEGAL: [612, 1008],
  B5: [498.9, 708.66],
};

export interface PdfOptions extends RenderOptions {
  pageSize?: string;
  marginMm?: number;
}

export interface PdfResult {
  buffer: Buffer;
  engine: "weasyprint" | "pdf-lib";
  pageCount: number | null;
}

export interface PdfServiceHealth {
  configured: boolean;
  reachable: boolean;
  engine: string | null;
  version: string | null;
  latencyMs: number | null;
  error: string | null;
}

function mmToPt(mm: number): number {
  return (mm * 72) / 25.4;
}

function baseUrl(): string {
  return env.WEASYPRINT_BASE_URL!.replace(/\/$/, "");
}

function authHeaders(): Record<string, string> {
  return env.WEASYPRINT_API_KEY ? { authorization: `Bearer ${env.WEASYPRINT_API_KEY}` } : {};
}

/** Cold-start probe used by the export panel and the admin diagnostics page. */
export async function checkPdfService(): Promise<PdfServiceHealth> {
  if (!env.WEASYPRINT_BASE_URL) {
    return {
      configured: false,
      reachable: false,
      engine: null,
      version: null,
      latencyMs: null,
      error: null,
    };
  }

  const started = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20_000);

  try {
    const response = await fetch(`${baseUrl()}/health`, {
      headers: authHeaders(),
      signal: controller.signal,
      cache: "no-store",
    });
    const payload = (await response.json().catch(() => null)) as {
      ok?: boolean;
      engine?: string;
      version?: string;
    } | null;

    return {
      configured: true,
      reachable: response.ok && payload?.ok === true,
      engine: payload?.engine ?? null,
      version: payload?.version ?? null,
      latencyMs: Date.now() - started,
      error: response.ok ? null : `Health check returned ${response.status}.`,
    };
  } catch (error) {
    return {
      configured: true,
      reachable: false,
      engine: null,
      version: null,
      latencyMs: Date.now() - started,
      error: error instanceof Error ? error.message : "Unreachable",
    };
  } finally {
    clearTimeout(timer);
  }
}

async function renderWithWeasyPrint(
  document: ExportDocument,
  options: PdfOptions,
): Promise<PdfResult> {
  const html = buildHtmlDocument(document, options);
  const pageSize = (options.pageSize ?? env.PDF_PAGE_SIZE).toUpperCase();
  const margin = options.marginMm ?? env.PDF_MARGIN_MM;

  // HF Spaces can cold-start; allow a generous ceiling for the first render.
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 120_000);

  try {
    const response = await fetch(`${baseUrl()}/render`, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/pdf", ...authHeaders() },
      body: JSON.stringify({
        html,
        page_size: pageSize,
        margin_mm: margin,
        base_url: baseUrl(),
        metadata: { title: document.title, author: document.author, lang: document.language },
      }),
      signal: controller.signal,
    });

    if (!response.ok) {
      const detail = (await response.text().catch(() => "")).slice(0, 300);
      logger.warn({ status: response.status, detail }, "WeasyPrint render failed");
      if (response.status === 401) {
        throw serviceUnavailable("PDF service rejected the key. Check WEASYPRINT_API_KEY.");
      }
      throw serviceUnavailable(`PDF service error (${response.status}). ${detail}`);
    }

    const contentType = response.headers.get("content-type") ?? "";
    if (!contentType.includes("pdf")) {
      throw serviceUnavailable("PDF service returned a non-PDF response.");
    }

    const buffer = Buffer.from(await response.arrayBuffer());
    if (buffer.byteLength < 512 || buffer.subarray(0, 5).toString("latin1") !== "%PDF-") {
      throw serviceUnavailable("PDF service returned an invalid document.");
    }

    return {
      buffer,
      engine: "weasyprint",
      pageCount: Number(response.headers.get("x-page-count")) || null,
    };
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") {
      throw serviceUnavailable(
        "PDF service timed out. It may be waking up — try again in a moment.",
      );
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

function wrapLine(
  text: string,
  font: Awaited<ReturnType<typeof PDFDocument.prototype.embedFont>>,
  size: number,
  maxWidth: number,
): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length === 0) return [""];

  const lines: string[] = [];
  let current = "";

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (font.widthOfTextAtSize(candidate, size) <= maxWidth) {
      current = candidate;
      continue;
    }
    if (current) lines.push(current);
    if (font.widthOfTextAtSize(word, size) > maxWidth) {
      let chunk = "";
      for (const char of word) {
        if (font.widthOfTextAtSize(chunk + char, size) > maxWidth && chunk) {
          lines.push(chunk);
          chunk = char;
        } else {
          chunk += char;
        }
      }
      current = chunk;
    } else {
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

async function renderWithPdfLib(document: ExportDocument, options: PdfOptions): Promise<PdfResult> {
  const sample = document.chapters.map((chapter) => `${chapter.title}\n${chapter.text}`).join("\n");
  if (requiresComplexShaping(sample)) {
    throw badRequest(
      "This document uses Arabic or another complex script and the PDF service is unavailable. Retry shortly, or export EPUB/DOCX which already support it fully.",
      { field: "format" },
    );
  }

  const sizeKey = (options.pageSize ?? env.PDF_PAGE_SIZE).toUpperCase();
  const [pageWidth, pageHeight] = PAGE_SIZES_PT[sizeKey] ?? PAGE_SIZES_PT.A5!;
  const margin = mmToPt(options.marginMm ?? env.PDF_MARGIN_MM);
  const bodySize = options.fontSizePt ?? 11;
  const lineHeight = bodySize * (options.lineHeight ?? 1.6);
  const maxWidth = pageWidth - margin * 2;

  const pdf = await PDFDocument.create();
  pdf.setTitle(document.title);
  pdf.setAuthor(document.author);
  pdf.setCreator("Harbook");
  pdf.setProducer("Harbook · pdf-lib");
  pdf.setCreationDate(new Date());
  if (document.description) pdf.setSubject(document.description);

  const regular = await pdf.embedFont(StandardFonts.TimesRoman);
  const bold = await pdf.embedFont(StandardFonts.TimesRomanBold);
  const italic = await pdf.embedFont(StandardFonts.TimesRomanItalic);

  const ink = rgb(0.106, 0.106, 0.122);
  const muted = rgb(0.36, 0.36, 0.4);
  const rule = rgb(0.85, 0.83, 0.78);

  let page = pdf.addPage([pageWidth, pageHeight]);
  let cursor = pageHeight - margin;
  let pageNumber = 1;

  const drawFooter = () => {
    const label = `${pageNumber}`;
    const width = regular.widthOfTextAtSize(label, 8.5);
    page.drawText(label, {
      x: (pageWidth - width) / 2,
      y: margin * 0.5,
      size: 8.5,
      font: regular,
      color: muted,
    });
  };

  const newPage = () => {
    drawFooter();
    page = pdf.addPage([pageWidth, pageHeight]);
    pageNumber += 1;
    cursor = pageHeight - margin;
  };

  const ensureSpace = (needed: number) => {
    if (cursor - needed < margin + 18) newPage();
  };

  const write = (
    text: string,
    opts: {
      font?: typeof regular;
      size?: number;
      color?: typeof ink;
      gapAfter?: number;
      indent?: number;
    } = {},
  ) => {
    const font = opts.font ?? regular;
    const size = opts.size ?? bodySize;
    const indent = opts.indent ?? 0;
    for (const line of wrapLine(text, font, size, maxWidth - indent)) {
      ensureSpace(lineHeight);
      cursor -= lineHeight;
      page.drawText(line, { x: margin + indent, y: cursor, size, font, color: opts.color ?? ink });
    }
    cursor -= opts.gapAfter ?? lineHeight * 0.35;
  };

  cursor = pageHeight * 0.66;
  write(document.title, { font: bold, size: bodySize * 2.1, gapAfter: bodySize * 0.9 });
  if (document.subtitle)
    write(document.subtitle, { font: italic, size: bodySize * 1.15, color: muted });
  write(document.author, {
    font: regular,
    size: bodySize * 1.05,
    color: muted,
    gapAfter: bodySize * 1.4,
  });
  write(`${document.totalWords.toLocaleString("en")} words · ${document.readingMinutes} min read`, {
    size: bodySize * 0.85,
    color: muted,
  });
  newPage();

  if (document.chapters.length > 1 && options.includeToc !== false) {
    write("Contents", { font: bold, size: bodySize * 1.5, gapAfter: bodySize * 0.8 });
    document.chapters.forEach((chapter, index) => {
      write(`${index + 1}.  ${chapter.title}`, {
        size: bodySize * 0.98,
        gapAfter: bodySize * 0.25,
      });
    });
    newPage();
  }

  for (const [chapterIndex, chapter] of document.chapters.entries()) {
    if (chapterIndex > 0 && options.chapterBreaks !== false) newPage();

    write(chapter.title, { font: bold, size: bodySize * 1.55, gapAfter: bodySize * 0.35 });
    ensureSpace(10);
    page.drawLine({
      start: { x: margin, y: cursor },
      end: { x: pageWidth - margin, y: cursor },
      thickness: 0.7,
      color: rule,
    });
    cursor -= lineHeight * 0.9;

    for (const block of chapter.text.split(/\n{2,}/)) {
      const trimmed = block.trim();
      if (trimmed) write(trimmed, { gapAfter: lineHeight * 0.4 });
    }
  }

  drawFooter();
  const bytes = await pdf.save();
  return { buffer: Buffer.from(bytes), engine: "pdf-lib", pageCount: pageNumber };
}

export async function renderPdf(
  document: ExportDocument,
  options: PdfOptions = {},
): Promise<PdfResult> {
  if (env.WEASYPRINT_BASE_URL) {
    try {
      return await renderWithWeasyPrint(document, options);
    } catch (error) {
      const sample = document.chapters.map((chapter) => chapter.text).join("\n");
      if (requiresComplexShaping(sample)) throw error;
      logger.warn({ err: error }, "WeasyPrint unavailable — using built-in Latin fallback");
      return renderWithPdfLib(document, options);
    }
  }
  return renderWithPdfLib(document, options);
}

export function pdfEngineAvailable(): { weasyprint: boolean; builtin: boolean } {
  return { weasyprint: Boolean(env.WEASYPRINT_BASE_URL), builtin: true };
}
