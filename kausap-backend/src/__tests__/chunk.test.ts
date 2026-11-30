import { describe, it, expect } from "vitest";
import { chunkText } from "../lib/chunk.js";

describe("chunkText", () => {
  it("overlaps neighbouring chunks by 100 chars", () => {
    const text = "a".repeat(2000);
    const chunks = chunkText(text);
    expect(chunks[0]).toHaveLength(800);
    expect(chunks[1]).toHaveLength(800);
    // 800 chunk, 700 step: chunk 2 starts 100 chars before chunk 1 ends
    expect(chunks.join("").length).toBeGreaterThan(text.length);
  });

  it("ends chunks at line breaks so rows are not cut in half", () => {
    const rows = Array.from({ length: 60 }, (_, i) => `Item ${i}: price ${i * 10} pesos each`);
    const chunks = chunkText(rows.join("\n"));
    expect(chunks.length).toBeGreaterThan(1);
    for (const chunk of chunks) {
      for (const line of chunk.split("\n")) expect(rows).toContain(line);
    }
  });

  it("covers the whole text and always terminates", () => {
    const text = Array.from({ length: 300 }, (_, i) => `line ${i}`).join("\n");
    const chunks = chunkText(text, 50, 49);
    expect(chunks[chunks.length - 1]).toContain("line 299");
  });

  it("drops tiny and empty chunks", () => {
    expect(chunkText("short")).toEqual([]);
    expect(chunkText("")).toEqual([]);
  });
});
