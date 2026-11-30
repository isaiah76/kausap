// Splits text into overlapping chunks for embedding. A chunk ends at the last
// line break past the half-way point of its window when there is one, so table
// rows and paragraphs are not cut in the middle.
export function chunkText(text: string, chunkSize = 800, overlap = 100): string[] {
  const chunks: string[] = [];
  let start = 0;

  while (start < text.length) {
    let end = Math.min(start + chunkSize, text.length);

    if (end < text.length) {
      const lineBreak = text.lastIndexOf("\n", end);
      if (lineBreak > start + chunkSize / 2) end = lineBreak + 1;
    }

    chunks.push(text.slice(start, end).trim());
    if (end >= text.length) break;
    // The next chunk re-reads the last `overlap` characters, starting at a line
    // start when there is one so a repeated row is whole. It always moves forward.
    let next = end - overlap;
    const lineStart = text.indexOf("\n", next);
    if (lineStart !== -1 && lineStart + 1 < end) next = lineStart + 1;
    start = Math.max(next, start + 1);
  }
  return chunks.filter((c) => c.length > 20);
}
