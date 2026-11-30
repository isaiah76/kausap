import * as cheerio from "cheerio";
import { safeFetchText } from "./safeFetch.js";

const SKIP_EXTENSIONS = /\.(pdf|jpe?g|png|gif|webp|svg|zip|mp4|mp3|docx?|xlsx?|css|js)$/i;
const BLOCKS = "h1,h2,h3,h4,h5,h6,p,li,dt,dd,pre,blockquote";

/** Readable text of one HTML page: headings and paragraphs, tables as "a | b" rows. */
export function pageText(html: string): { title: string; text: string; $: cheerio.CheerioAPI } {
  const $ = cheerio.load(html);
  const title = $("title").first().text().trim();

  // Keep link targets for the crawler, then drop everything that isn't content.
  const links = $("a[href]").clone();
  $("script,style,noscript,svg,nav,footer,form,iframe,template").remove();

  $("tr").each((_, tr) => {
    const cells = $(tr)
      .find("th,td")
      .map((__, cell) => $(cell).text().replace(/\s+/g, " ").trim())
      .get()
      .filter(Boolean);
    $(tr).replaceWith($("<p>").text(cells.join(" | ")));
  });

  const lines: string[] = [];
  $(BLOCKS).each((_, el) => {
    // Containers (e.g. <li><p>..</p></li>) are skipped; their children are visited.
    if ($(el).find(BLOCKS).length) return;
    const line = $(el).text().replace(/\s+/g, " ").trim();
    if (!line || line === lines[lines.length - 1]) return;
    lines.push(/^h[1-6]$/i.test(el.tagName) ? `# ${line}` : line);
  });

  // Return a document that still has the original links for discoverLinks().
  const withLinks = cheerio.load("<body></body>");
  withLinks("body").append(links);
  return { title, text: lines.join("\n"), $: withLinks };
}

/** Same-site page links found on a page, absolute, without #fragments, deduplicated. */
export function discoverLinks($: cheerio.CheerioAPI, pageUrl: string): string[] {
  const base = new URL(pageUrl);
  const found = new Set<string>();

  $("a[href]").each((_, a) => {
    try {
      const link = new URL($(a).attr("href")!, base);
      link.hash = "";
      if (
        (link.protocol === "http:" || link.protocol === "https:") &&
        link.hostname === base.hostname &&
        !SKIP_EXTENSIONS.test(link.pathname) &&
        link.toString() !== base.toString()
      ) {
        found.add(link.toString());
      }
    } catch {
      // not a usable URL; ignore
    }
  });
  return [...found];
}

export interface CrawlResult {
  text: string;
  pages: number;
}

/**
 * Reads a page, and with crawl=true also the pages it links to on the same
 * site (one level deep, up to maxPages). Pages that fail are skipped, but the
 * first page must work.
 * shortcut: robots.txt is not read; add it before pointing customers at sites they don't own.
 */
export async function importWebsite(
  startUrl: string,
  {
    crawl = false,
    maxPages = 15,
    timeBudgetMs = 30_000,
  }: { crawl?: boolean; maxPages?: number; timeBudgetMs?: number } = {},
): Promise<CrawlResult> {
  const first = await safeFetchText(startUrl, { contentTypes: /^text\/html|^application\/xhtml/ });
  const home = pageText(first.text);

  const sections: string[] = [];
  const add = (url: string, p: { title: string; text: string }) => {
    if (p.text.length >= 20) sections.push(`## ${p.title || url} (${url})\n${p.text}`);
  };
  add(first.url, home);

  if (crawl) {
    const deadline = Date.now() + timeBudgetMs;
    const queue = discoverLinks(home.$, first.url).slice(0, maxPages - 1);
    for (const link of queue) {
      if (Date.now() > deadline) break; // keep what we have rather than time out the request
      try {
        const page = await safeFetchText(link, { contentTypes: /^text\/html|^application\/xhtml/ });
        add(page.url, pageText(page.text));
      } catch (err) {
        console.warn(`[crawl] skipped ${link}:`, (err as Error).message);
      }
    }
  }

  if (sections.length === 0) {
    throw new Error("No readable text was found on that page.");
  }
  return { text: sections.join("\n\n"), pages: sections.length };
}
