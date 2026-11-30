import { parse } from "csv-parse/sync";
import { safeFetchText, UnexpectedContentError } from "./safeFetch.js";

/**
 * Turns a Google Sheets link (or any direct CSV link) into a CSV download URL.
 * The sheet must be shared as "Anyone with the link can view".
 */
export function sheetCsvUrl(input: string): string {
  let url: URL;
  try {
    url = new URL(input.trim());
  } catch {
    throw new Error("That is not a valid link.");
  }

  if (url.hostname === "docs.google.com") {
    const id = url.pathname.match(/^\/spreadsheets\/d\/([\w-]+)/)?.[1];
    if (!id) throw new Error("That does not look like a Google Sheets link.");
    const gid = url.searchParams.get("gid") ?? url.hash.match(/gid=(\d+)/)?.[1];
    return `https://docs.google.com/spreadsheets/d/${id}/export?format=csv${gid ? `&gid=${gid}` : ""}`;
  }

  return url.toString();
}

/**
 * One self-contained line per row ("Item: Rice; Price: 55") so a search hit on a
 * row always carries its column names, and chunking never splits a row.
 */
export function csvToText(csv: string): string {
  const rows: string[][] = parse(csv, {
    skip_empty_lines: true,
    relax_column_count: true,
    bom: true,
  });
  if (rows.length === 0) return "";

  const [header, ...body] = rows;
  const names = header.map((h, i) => h.trim() || `Column ${i + 1}`);

  return body
    .map((row) =>
      row
        .map((value, i) => [names[i] ?? `Column ${i + 1}`, value.trim()] as const)
        .filter(([, value]) => value)
        .map(([name, value]) => `${name}: ${value}`)
        .join("; "),
    )
    .filter(Boolean)
    .join("\n");
}

export async function fetchSheetText(input: string): Promise<string> {
  try {
    const { text } = await safeFetchText(sheetCsvUrl(input), {
      contentTypes: /^(text\/csv|text\/plain|application\/csv|application\/vnd\.ms-excel)/,
    });
    return csvToText(text);
  } catch (err) {
    if (err instanceof UnexpectedContentError) {
      throw new Error(
        'Could not read that sheet. Share it as "Anyone with the link can view" and try again.',
      );
    }
    throw err;
  }
}
