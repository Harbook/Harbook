import { describe, expect, it } from "vitest";
import { createEmptyDocument, processDocument } from "@/server/editor/document.service";

describe("processDocument", () => {
  it("extracts text and word count from a Tiptap document", () => {
    const result = processDocument({
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "text", text: "Hello world" }] },
        { type: "paragraph", content: [{ type: "text", text: "Second line" }] },
      ],
    });
    expect(result.contentText).toContain("Hello world");
    expect(result.contentText).toContain("Second line");
    expect(result.wordCount).toBe(4);
  });

  it("drops unknown node types", () => {
    const result = processDocument({
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "text", text: "Keep me" }] },
        { type: "script", content: [{ type: "text", text: "evil()" }] },
      ],
    });
    expect(result.contentText).toBe("Keep me");
    expect(JSON.stringify(result.content)).not.toContain("evil");
  });

  it("strips javascript links but keeps the text", () => {
    const result = processDocument({
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            {
              type: "text",
              text: "click",
              marks: [{ type: "link", attrs: { href: "javascript:alert(1)" } }],
            },
          ],
        },
      ],
    });
    expect(result.contentText).toBe("click");
    expect(JSON.stringify(result.content)).not.toContain("javascript:");
  });

  it("rejects non-doc roots", () => {
    expect(() => processDocument({ type: "paragraph" })).toThrow();
  });

  it("creates an empty document", () => {
    const empty = createEmptyDocument();
    const result = processDocument(empty);
    expect(result.wordCount).toBe(0);
    expect(result.content.type).toBe("doc");
  });
});
