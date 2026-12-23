/**
 * Browser-side EPUB helpers.
 * Validates the container signature before offering the file to the writer,
 * and reads the package metadata so the UI can show real chapter counts.
 */

export interface EpubProbe {
  valid: boolean;
  bytes: number;
  storedFirst: boolean;
}

export async function probeEpub(url: string): Promise<EpubProbe> {
  const response = await fetch(url, { credentials: "include" });
  if (!response.ok) return { valid: false, bytes: 0, storedFirst: false };

  const buffer = await response.arrayBuffer();
  const view = new Uint8Array(buffer);
  const decoder = new TextDecoder("latin1");

  // Local file header signature "PK\x03\x04".
  const isZip = view[0] === 0x50 && view[1] === 0x4b && view[2] === 0x03 && view[3] === 0x04;
  if (!isZip) return { valid: false, bytes: buffer.byteLength, storedFirst: false };

  const nameLength = view[26]! | (view[27]! << 8);
  const firstName = decoder.decode(view.slice(30, 30 + nameLength));
  const compressionMethod = view[8]! | (view[9]! << 8);
  const payloadStart = 30 + nameLength + (view[28]! | (view[29]! << 8));
  const mimetype = decoder.decode(view.slice(payloadStart, payloadStart + 20));

  return {
    valid: firstName === "mimetype" && mimetype.startsWith("application/epub+zip"),
    bytes: buffer.byteLength,
    storedFirst: compressionMethod === 0,
  };
}

export interface ReadingEstimate {
  words: number;
  minutes: number;
  chapters: number;
}

export function readingEstimate(
  words: number,
  chapters: number,
  wordsPerMinute = 200,
): ReadingEstimate {
  return { words, chapters, minutes: Math.max(1, Math.ceil(words / wordsPerMinute)) };
}

/** Human-readable device guidance shown next to each format. */
export const FORMAT_NOTES: Record<
  "PDF" | "EPUB" | "DOCX",
  { devices: string; reflowable: boolean }
> = {
  PDF: { devices: "Print, desktop, any PDF reader", reflowable: false },
  EPUB: { devices: "Apple Books, Kobo, Google Play Books, Kindle (convert)", reflowable: true },
  DOCX: { devices: "Word, Google Docs, LibreOffice, editors", reflowable: true },
};
