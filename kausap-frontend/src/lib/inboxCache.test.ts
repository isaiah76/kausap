import { describe, it, expect } from "vitest";
import {
  applyMessageToChat,
  applyMessageToSessions,
  applyStatusToSessions,
  removeSession,
  replaceChatMessage,
} from "./inboxCache";
import type { Message, Session, SessionWithMessages } from "../types/api";

const msg = (id: string, createdAt = "2026-01-01T00:00:10Z", extra: Partial<Message> = {}): Message => ({
  id, sessionId: "s1", mid: null, sender: "USER", text: id, attachmentUrl: null, createdAt, ...extra,
});
const session = (id: string, lastActivity: string): Session =>
  ({ id, lastActivity, status: "BOT_ACTIVE", messages: [] } as unknown as Session);
const sessionsData = (...pages: Session[][]) => ({ pages, pageParams: pages.map(() => "") });
const chatData = (...pages: Message[][]) => ({
  pages: pages.map((messages) => ({ id: "s1", status: "BOT_ACTIVE", messages } as unknown as SessionWithMessages)),
  pageParams: pages.map(() => ""),
});

describe("inbox cache updaters", () => {
  it("moves a session to the top with its new message", () => {
    const data = sessionsData([session("a", "t1"), session("b", "t0")], [session("c", "t-1")]);
    const { data: next, found } = applyMessageToSessions(data, "c", msg("m1"));
    expect(found).toBe(true);
    expect(next!.pages[0].map((s) => s.id)).toEqual(["c", "a", "b"]);
    expect(next!.pages[1]).toEqual([]);
    expect(next!.pages[0][0].messages[0].id).toBe("m1");
    expect(data.pages[0].length).toBe(2); // input untouched
  });

  it("reports a session that is not loaded", () => {
    expect(applyMessageToSessions(sessionsData([session("a", "t")]), "zzz", msg("m")).found).toBe(false);
    expect(applyMessageToSessions(undefined, "a", msg("m")).found).toBe(false);
  });

  it("updates status and removes sessions", () => {
    const data = sessionsData([session("a", "t"), session("b", "t")]);
    expect(applyStatusToSessions(data, "b", "HUMAN_HANDOFF")!.pages[0][1].status).toBe("HUMAN_HANDOFF");
    expect(removeSession(data, "a")!.pages[0].map((s) => s.id)).toEqual(["b"]);
  });

  it("appends a message once, by id or by Meta mid", () => {
    const data = chatData([msg("m1", undefined, { mid: "mid1" })]);
    expect(applyMessageToChat(data, msg("m2"))!.pages[0].messages.map((m) => m.id)).toEqual(["m1", "m2"]);
    expect(applyMessageToChat(data, msg("m1"))).toBe(data);
    expect(applyMessageToChat(data, msg("other", undefined, { mid: "mid1" }))).toBe(data);
  });

  it("replaces an optimistic message with the saved one", () => {
    const data = chatData([msg("m1"), msg("tmp-1", undefined, { pending: true })]);
    const next = replaceChatMessage(data, "tmp-1", msg("real-1"));
    expect(next!.pages[0].messages.map((m) => m.id)).toEqual(["m1", "real-1"]);
  });

  it("drops the optimistic message when the saved one already arrived over the socket", () => {
    const data = chatData([msg("m1"), msg("real-1"), msg("tmp-1", undefined, { pending: true })]);
    const next = replaceChatMessage(data, "tmp-1", msg("real-1"));
    expect(next!.pages[0].messages.map((m) => m.id)).toEqual(["m1", "real-1"]);
  });
});
