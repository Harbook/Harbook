/**
 * Browser-side PDF helpers: download, print and a lightweight integrity check.
 * Used by the export panel so a completed job behaves like a real document.
 */

export interface PdfProbe {
  valid: boolean;
  bytes: number;
  pageHint: number | null;
}

export async function probePdf(url: string): Promise<PdfProbe> {
  const response = await fetch(url, { credentials: "include" });
  if (!response.ok) return { valid: false, bytes: 0, pageHint: null };

  const buffer = await response.arrayBuffer();
  const bytes = buffer.byteLength;
  const head = new TextDecoder("latin1").decode(new Uint8Array(buffer.slice(0, 5)));
  const tail = new TextDecoder("latin1").decode(
    new Uint8Array(buffer.slice(Math.max(0, bytes - 2048))),
  );

  const pageMatches = tail.match(/\/Count\s+(\d+)/);
  return {
    valid: head.startsWith("%PDF-") && bytes > 512,
    bytes,
    pageHint: pageMatches?.[1] ? Number(pageMatches[1]) : null,
  };
}

export async function downloadFile(url: string, filename: string): Promise<void> {
  const response = await fetch(url, { credentials: "include" });
  if (!response.ok) throw new Error(`Download failed (${response.status}).`);

  const blob = await response.blob();
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = objectUrl;
  link.download = filename;
  link.rel = "noopener";
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(objectUrl), 4000);
}

/** Opens the PDF in a hidden frame and triggers the native print dialog. */
export async function printPdf(url: string): Promise<void> {
  const response = await fetch(url, { credentials: "include" });
  if (!response.ok) throw new Error(`Could not load the document (${response.status}).`);

  const blob = await response.blob();
  const objectUrl = URL.createObjectURL(blob);
  const frame = document.createElement("iframe");
  frame.style.position = "fixed";
  frame.style.inset = "0";
  frame.style.width = "1px";
  frame.style.height = "1px";
  frame.style.opacity = "0";
  frame.src = objectUrl;

  await new Promise<void>((resolve, reject) => {
    frame.onload = () => resolve();
    frame.onerror = () => reject(new Error("Could not render the document for printing."));
    document.body.appendChild(frame);
  });

  try {
    frame.contentWindow?.focus();
    frame.contentWindow?.print();
  } finally {
    setTimeout(() => {
      frame.remove();
      URL.revokeObjectURL(objectUrl);
    }, 60_000);
  }
}

/**
 * CHANGE (security/regex): trim dashes with an explicit loop instead of
 * a regex with alternation. `/^-+|-+$/g` can exhibit polynomial backtracking
 * on inputs containing many `-` characters, which CodeQL flags as a
 * potential ReDoS vector when the input is not bounded.
 */
function trimDashes(input: string): string {
  let start = 0;
  let end = input.length;
  while (start < end && input.charCodeAt(start) === 45 /* "-" */) start++;
  while (end > start && input.charCodeAt(end - 1) === 45 /* "-" */) end--;
  return input.slice(start, end);
}

export function exportFilename(title: string, format: string): string {
  const slug =
    trimDashes(title.trim().replace(/[^\p{L}\p{N}]+/gu, "-")).toLowerCase() || "document";
  return `${slug}.${format.toLowerCase()}`;
}
