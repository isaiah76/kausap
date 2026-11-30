import { describe, it, expect } from "vitest";
import { buildRows, filterSessions } from "./inboxUtils";
import type { Session } from "../../../types/api";

const s = (id: string, over: Partial<Session> = {}): Session =>
  ({
    id,
    pageId: "p1",
    psid: `psid-${id}`,
    name: id,
    status: "BOT_ACTIVE",
    lastActivity: "2026-01-01T00:00:00Z",
    page: { pageId: "FB1", pageName: "Shop", platform: "FACEBOOK" },
    messages: [{ text: `hello from ${id}` } as any],
    ...over,
  }) as Session;

describe("filterSessions", () => {
  const list = [
    s("ana", { messages: [{ text: "where is my order" } as any] }),
    s("ben", { status: "HUMAN_HANDOFF" }),
    s("cy", { page: { pageId: "FB2", pageName: "Cafe", platform: "FACEBOOK" } }),
  ];
  const all = { query: "", pageId: "ALL", status: "ALL" };

  it("returns everything with no filters", () => expect(filterSessions(list, all)).toHaveLength(3));
  it("searches name, psid and last message, case-insensitively", () => {
    expect(filterSessions(list, { ...all, query: "ORDER" }).map((x) => x.id)).toEqual(["ana"]);
    expect(filterSessions(list, { ...all, query: "psid-ben" }).map((x) => x.id)).toEqual(["ben"]);
    expect(filterSessions(list, { ...all, query: "  cy " }).map((x) => x.id)).toEqual(["cy"]);
  });
  it("filters by page and mode", () => {
    expect(filterSessions(list, { ...all, pageId: "FB2" }).map((x) => x.id)).toEqual(["cy"]);
    expect(filterSessions(list, { ...all, status: "HUMAN_HANDOFF" }).map((x) => x.id)).toEqual(["ben"]);
  });
});

describe("buildRows", () => {
  it("puts a header before each page's sessions, keeping order", () => {
    const rows = buildRows([
      s("a"),
      s("b", { page: { pageId: "FB2", pageName: "Cafe", platform: "FACEBOOK" } }),
      s("c"),
    ]);
    expect(rows.map((r) => (r.kind === "header" ? `H:${r.pageName}(${r.count})` : r.session.id))).toEqual([
      "H:Shop(2)",
      "a",
      "c",
      "H:Cafe(1)",
      "b",
    ]);
  });
  it("is empty for no sessions", () => expect(buildRows([])).toEqual([]));
});
