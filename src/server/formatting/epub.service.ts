import JSZip from "jszip";
import { createHash, randomUUID } from "node:crypto";
import { createLogger } from "@/server/core/logger";
import {
  buildStylesheet,
  escapeHtml,
  type ExportDocument,
  type RenderOptions,
} from "@/server/formatting/renderer.service";

const logger = createLogger("formatting:epub");

/**
 * EPUB 3.3 writer.
 * Fully Unicode-native, so Arabic and every other script round-trip correctly
 * with `dir="rtl"` and proper `page-progression-direction`.
 * The mimetype entry is stored uncompressed as the specification requires.
 */

export interface EpubResult {
  buffer: Buffer;
  chapterCount: number;
  hasCover: boolean;
}

function xhtml(
  title: string,
  language: string,
  dir: "ltr" | "rtl",
  body: string,
  cssHref = "styles/book.css",
): string {
  return `<?xml version="1.0" encoding="utf-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="${escapeHtml(language)}" xml:lang="${escapeHtml(language)}" dir="${dir}">
<head>
<meta charset="utf-8"/>
<title>${escapeHtml(title)}</title>
<link rel="stylesheet" type="text/css" href="${cssHref}"/>
</head>
<body>
${body}
</body>
</html>`;
}

async function fetchCover(
  url: string,
): Promise<{ data: Buffer; mediaType: string; extension: string } | null> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 20_000);
    const response = await fetch(url, { signal: controller.signal });
    clearTimeout(timer);
    if (!response.ok) return null;

    const mediaType = (response.headers.get("content-type") ?? "image/jpeg").split(";")[0]!.trim();
    if (!mediaType.startsWith("image/")) return null;

    const data = Buffer.from(await response.arrayBuffer());
    if (data.byteLength > 8 * 1024 * 1024) return null;

    const extension =
      mediaType === "image/png"
        ? "png"
        : mediaType === "image/webp"
          ? "webp"
          : mediaType === "image/gif"
            ? "gif"
            : "jpg";
    return { data, mediaType, extension };
  } catch (error) {
    logger.warn({ err: error }, "Cover fetch failed — exporting without cover art");
    return null;
  }
}

export async function renderEpub(
  document: ExportDocument,
  options: RenderOptions = {},
): Promise<EpubResult> {
  const zip = new JSZip();
  const uid = `urn:uuid:${randomUUID()}`;
  const dir: "ltr" | "rtl" = /^(ar|he|fa|ur)/i.test(document.language) ? "rtl" : "ltr";
  const modified = new Date().toISOString().replace(/\.\d{3}Z$/, "Z");

  // 1. mimetype must be first and uncompressed.
  zip.file("mimetype", "application/epub+zip", { compression: "STORE" });

  // 2. Container descriptor.
  zip.file(
    "META-INF/container.xml",
    `<?xml version="1.0" encoding="utf-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles>
    <rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/>
  </rootfiles>
</container>`,
  );

  zip.folder("OEBPS")!.folder("styles")!.file("book.css", buildStylesheet(options));

  // 3. Cover image.
  const cover = document.coverImageUrl ? await fetchCover(document.coverImageUrl) : null;
  if (cover) {
    zip.file(`OEBPS/images/cover.${cover.extension}`, cover.data);
  }

  // 4. Front matter.
  const titleBody = `<section class="cover-page" epub:type="titlepage">
  ${cover ? `<img src="images/cover.${cover.extension}" alt=""/>` : ""}
  <h1 class="cover-title">${escapeHtml(document.title)}</h1>
  ${document.subtitle ? `<p class="cover-author">${escapeHtml(document.subtitle)}</p>` : ""}
  <p class="cover-author">${escapeHtml(document.author)}</p>
  <p class="meta">${document.totalWords.toLocaleString("en")} words · ${document.readingMinutes} min</p>
</section>`;
  zip.file(
    "OEBPS/text/title.xhtml",
    xhtml(document.title, document.language, dir, titleBody, "../styles/book.css"),
  );

  // 5. Chapters.
  document.chapters.forEach((chapter, index) => {
    const number = String(index + 1).padStart(3, "0");
    const body = `<section epub:type="chapter" id="ch-${index + 1}">
  <h1 class="chapter-title">${escapeHtml(chapter.title)}</h1>
  ${chapter.html}
</section>`;
    zip.file(
      `OEBPS/text/chapter-${number}.xhtml`,
      xhtml(chapter.title, document.language, dir, body, "../styles/book.css"),
    );
  });

  // 6. EPUB 3 navigation document — labels follow the book's language.
  const TOC_LABELS: Record<
    string,
    { toc: string; titlePage: string; startReading: string; landmarks: string }
  > = {
    ar: {
      toc: "المحتويات",
      titlePage: "صفحة العنوان",
      startReading: "بداية المحتوى",
      landmarks: "المعالم",
    },
    en: {
      toc: "Contents",
      titlePage: "Title page",
      startReading: "Start of content",
      landmarks: "Landmarks",
    },
    fr: {
      toc: "Table des matières",
      titlePage: "Page de titre",
      startReading: "Début du contenu",
      landmarks: "Repères",
    },
    de: {
      toc: "Inhalt",
      titlePage: "Titelseite",
      startReading: "Beginn des Inhalts",
      landmarks: "Marken",
    },
    es: {
      toc: "Índice",
      titlePage: "Portada",
      startReading: "Inicio del contenido",
      landmarks: "Puntos de referencia",
    },
    tr: {
      toc: "İçindekiler",
      titlePage: "Başlık sayfası",
      startReading: "İçeriğin başlangıcı",
      landmarks: "Yer işaretleri",
    },
  };

  const labels = TOC_LABELS[document.language.toLowerCase()] ?? TOC_LABELS.en;

  const navItems = document.chapters
    .map(
      (chapter, index) =>
        `<li><a href="text/chapter-${String(index + 1).padStart(3, "0")}.xhtml">${escapeHtml(chapter.title)}</a></li>`,
    )
    .join("\n      ");

  zip.file(
    "OEBPS/nav.xhtml",
    xhtml(
      labels.toc,
      document.language,
      dir,
      `<nav epub:type="toc" id="toc">
  <h1>${escapeHtml(labels.toc)}</h1>
  <ol>
    <li><a href="text/title.xhtml">${escapeHtml(document.title)}</a></li>
    ${navItems}
  </ol>
</nav>
<nav epub:type="landmarks" hidden="hidden">
  <h2>${escapeHtml(labels.landmarks)}</h2>
  <ol>
    <li><a epub:type="titlepage" href="text/title.xhtml">${escapeHtml(labels.titlePage)}</a></li>
    <li><a epub:type="bodymatter" href="text/chapter-001.xhtml">${escapeHtml(labels.startReading)}</a></li>
  </ol>
</nav>`,
      "styles/book.css",
    ),
  );

  // 7. Package document.
  const manifestItems = [
    `<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>`,
    `<item id="css" href="styles/book.css" media-type="text/css"/>`,
    `<item id="title" href="text/title.xhtml" media-type="application/xhtml+xml"/>`,
    ...document.chapters.map(
      (_chapter, index) =>
        `<item id="ch${index + 1}" href="text/chapter-${String(index + 1).padStart(3, "0")}.xhtml" media-type="application/xhtml+xml"/>`,
    ),
    ...(cover
      ? [
          `<item id="cover-image" href="images/cover.${cover.extension}" media-type="${cover.mediaType}" properties="cover-image"/>`,
        ]
      : []),
  ].join("\n    ");

  const spineItems = [
    `<itemref idref="title"/>`,
    ...document.chapters.map((_chapter, index) => `<itemref idref="ch${index + 1}"/>`),
  ].join("\n    ");

  const identifierDigest = createHash("sha256")
    .update(`${document.title}|${document.author}|${modified}`)
    .digest("hex")
    .slice(0, 12);

  zip.file(
    "OEBPS/content.opf",
    `<?xml version="1.0" encoding="utf-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="pub-id" xml:lang="${escapeHtml(document.language)}" dir="${dir}">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:identifier id="pub-id">${uid}</dc:identifier>
    <dc:title>${escapeHtml(document.title)}</dc:title>
    <dc:creator>${escapeHtml(document.author)}</dc:creator>
    <dc:language>${escapeHtml(document.language)}</dc:language>
    ${document.description ? `<dc:description>${escapeHtml(document.description)}</dc:description>` : ""}
    <dc:publisher>Harbook</dc:publisher>
    <dc:date>${modified.slice(0, 10)}</dc:date>
    <meta property="dcterms:modified">${modified}</meta>
    <meta property="schema:accessMode">textual</meta>
    <meta property="schema:accessModeSufficient">textual</meta>
    <meta property="schema:accessibilityFeature">tableOfContents</meta>
    <meta property="schema:accessibilityFeature">readingOrder</meta>
    <meta name="universal:id" content="${identifierDigest}"/>
    ${cover ? `<meta name="cover" content="cover-image"/>` : ""}
  </metadata>
  <manifest>
    ${manifestItems}
  </manifest>
  <spine page-progression-direction="${dir}">
    ${spineItems}
  </spine>
</package>`,
  );

  const buffer = await zip.generateAsync({
    type: "nodebuffer",
    compression: "DEFLATE",
    compressionOptions: { level: 9 },
    mimeType: "application/epub+zip",
  });

  return { buffer, chapterCount: document.chapters.length, hasCover: Boolean(cover) };
}
