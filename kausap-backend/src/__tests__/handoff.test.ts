import { describe, it, expect } from "vitest";
import { normalizeAction, nextSessionState } from "../lib/handoff.js";

const on = (offered: boolean) => ({ enabled: true, offered });

describe("normalizeAction", () => {
  it("never hands off when the workspace turned handoff off", () => {
    for (const action of ["offer_human", "escalate", "none"]) {
      expect(normalizeAction(action, { enabled: false, offered: true })).toBe("none");
    }
  });

  it("only escalates after an offer was made", () => {
    expect(normalizeAction("escalate", on(true))).toBe("escalate");
    expect(normalizeAction("escalate", on(false))).toBe("offer_human");
  });

  it("passes offers through and treats unknown values as none", () => {
    expect(normalizeAction("offer_human", on(false))).toBe("offer_human");
    expect(normalizeAction("offer_human", on(true))).toBe("offer_human");
    expect(normalizeAction("transfer", on(true))).toBe("none");
    expect(normalizeAction(undefined, on(false))).toBe("none");
  });
});

describe("nextSessionState", () => {
  it("an offer waits for the answer without changing status", () => {
    expect(nextSessionState({ status: "BOT_ACTIVE" }, "offer_human")).toEqual({
      status: "BOT_ACTIVE",
      handoffOffered: true,
    });
  });

  it("escalating hands the chat to a human and clears the offer", () => {
    expect(nextSessionState({ status: "BOT_ACTIVE" }, "escalate")).toEqual({
      status: "HUMAN_HANDOFF",
      handoffOffered: false,
    });
  });

  it("anything else (declining, a new topic) clears a pending offer", () => {
    expect(nextSessionState({ status: "BOT_ACTIVE" }, "none")).toEqual({
      status: "BOT_ACTIVE",
      handoffOffered: false,
    });
  });
});
