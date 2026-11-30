import { describe, it, expect, vi, beforeEach } from "vitest";

const safeFetchText = vi.hoisted(() => vi.fn());
vi.mock("../lib/safeFetch.js", () => ({ safeFetchText }));

import {
  pageText,
  discoverLinks,
  importWebsite,
  parseRobotsTxt,
  isAllowedByRobots,
} from "../lib/crawl.js";

const html = (body: string, title = "Shop") =>
  `<html><head><title>${title}</title></head><body>${body}</body></html>`;
const page = (url: string, body: string, title?: string) => ({
  url,
  contentType: "text/html",
  text: html(body, title),
});

beforeEach(() => vi.resetAllMocks());

describe("pageText", () => {
  it("keeps headings, paragraphs and table rows; drops scripts and navigation", () => {
    const { text, title } = pageText(
      html(`<nav>Home | About</nav><script>alert(1)</script>
        <h1>Menu</h1><p>Fresh   bread daily.</p>
        <table><tr><th>Item</th><th>Price</th></tr><tr><td>Pandesal</td><td>₱5</td></tr></table>
        <ul><li>Open 6am to 6pm</li></ul><footer>© shop</footer>`),
    );
    expect(title).toBe("Shop");
    expect(text).toBe("# Menu\nFresh bread daily.\nItem | Price\nPandesal | ₱5\nOpen 6am to 6pm");
  });
});

describe("discoverLinks", () => {
  it("keeps same-site page links only", () => {
    const { $ } = pageText(
      html(`<a href="/menu">Menu</a><a href="/menu#top">Menu again</a>
        <a href="https://other.com/x">Other</a><a href="/photo.png">Photo</a>
        <a href="mailto:a@b.co">Mail</a><a href="contact">Contact</a><a href="/">Home</a>`),
    );
    expect(discoverLinks($, "https://shop.com/")).toEqual([
      "https://shop.com/menu",
      "https://shop.com/contact",
    ]);
  });
});

describe("robots.txt parsing", () => {
  it("prefers KausapBot/Kausap user-agent group and uses longest prefix match", () => {
    const botRules = parseRobotsTxt(`User-agent: *\nAllow: /\n\nUser-agent: KausapBot\nDisallow: /\n`);
    expect(isAllowedByRobots("/menu", botRules)).toBe(false);

    const rules = parseRobotsTxt(
      `User-agent: *\nDisallow: /admin\nAllow: /admin/public\n\nUser-agent: Kausap\nDisallow: /private\n`,
    );
    expect(isAllowedByRobots("/private/data", rules)).toBe(false);
    expect(isAllowedByRobots("/admin", rules)).toBe(true);

    const wildcard = parseRobotsTxt(`User-agent: *\nDisallow: /admin\nAllow: /admin/public\n`);
    expect(isAllowedByRobots("/admin/secret", wildcard)).toBe(false);
    expect(isAllowedByRobots("/admin/public/faq", wildcard)).toBe(true);
  });
});

describe("importWebsite", () => {
  it("reads one page without crawling by default when robots.txt is missing", async () => {
    safeFetchText.mockRejectedValueOnce(new Error("HTTP 404")); // /robots.txt
    safeFetchText.mockResolvedValueOnce(
      page("https://shop.com/", "<p>We sell fresh bread and pastries.</p>"),
    );
    const result = await importWebsite("https://shop.com/");
    expect(result.pages).toBe(1);
    expect(safeFetchText).toHaveBeenCalledTimes(2);
    expect(result.text).toContain("## Shop (https://shop.com/)");
  });

  it("crawls linked pages, skips failures, and respects the page cap", async () => {
    safeFetchText.mockRejectedValueOnce(new Error("HTTP 404")); // /robots.txt
    safeFetchText.mockResolvedValueOnce(
      page(
        "https://shop.com/",
        `<p>Welcome to the shop, we sell many things.</p>` +
          [1, 2, 3, 4].map((n) => `<a href="/p${n}">p${n}</a>`).join(""),
      ),
    );
    safeFetchText.mockResolvedValueOnce(
      page("https://shop.com/p1", "<p>Page one has useful content.</p>", "One"),
    );
    safeFetchText.mockRejectedValueOnce(new Error("HTTP 404"));
    safeFetchText.mockResolvedValueOnce(
      page("https://shop.com/p3", "<p>Page three has useful content.</p>", "Three"),
    );

    const result = await importWebsite("https://shop.com/", { crawl: true, maxPages: 4 });
    expect(safeFetchText).toHaveBeenCalledTimes(5); // robots.txt + start + first 3 links
    expect(result.pages).toBe(3);
    expect(result.text).toContain("## One (https://shop.com/p1)");
    expect(result.text).not.toContain("p4");
  });

  it("rejects disallowed start URLs and skips disallowed linked pages", async () => {
    safeFetchText.mockResolvedValueOnce({
      url: "https://shop.com/robots.txt",
      contentType: "text/plain",
      text: "User-agent: *\nDisallow: /private\n",
    });
    await expect(importWebsite("https://shop.com/private/menu")).rejects.toThrow(/robots\.txt/);

    safeFetchText.mockResolvedValueOnce({
      url: "https://shop.com/robots.txt",
      contentType: "text/plain",
      text: "User-agent: *\nDisallow: /private\n",
    });
    safeFetchText.mockResolvedValueOnce(
      page(
        "https://shop.com/",
        `<p>Welcome to the shop, we sell many things.</p><a href="/private/a">Private</a><a href="/public">Public</a>`,
      ),
    );
    safeFetchText.mockResolvedValueOnce(
      page("https://shop.com/public", "<p>Public page with useful content.</p>", "Public"),
    );

    const result = await importWebsite("https://shop.com/", { crawl: true });
    expect(result.pages).toBe(2);
    expect(result.text).not.toContain("/private/a");
    expect(result.text).toContain("## Public (https://shop.com/public)");
  });

  it("fails when the first page cannot be read or is empty", async () => {
    safeFetchText.mockRejectedValueOnce(new Error("HTTP 404")); // /robots.txt
    safeFetchText.mockRejectedValueOnce(new Error("HTTP 500"));
    await expect(importWebsite("https://shop.com/")).rejects.toThrow("HTTP 500");

    safeFetchText.mockRejectedValueOnce(new Error("HTTP 404")); // /robots.txt
    safeFetchText.mockResolvedValueOnce(page("https://shop.com/", "<p>hi</p>"));
    await expect(importWebsite("https://shop.com/")).rejects.toThrow("No readable text");
  });
});
