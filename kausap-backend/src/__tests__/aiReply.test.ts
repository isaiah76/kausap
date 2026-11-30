import { describe, it, expect, vi } from "vitest";

vi.mock("@google/genai", () => ({
  GoogleGenAI: class {},
  Type: { OBJECT: "OBJECT", STRING: "STRING" },
}));

import { parseModelReply } from "../lib/ai.js";

const on = (offered = false) => ({ enabled: true, offered });

describe("parseModelReply", () => {
  it("reads reply and action from JSON", () => {
    expect(parseModelReply('{"reply":" Connect you to a person? ","action":"offer_human"}', on())).toEqual({
      reply: "Connect you to a person?",
      action: "offer_human",
    });
  });

  it("turns an escalation that was never offered into an honest offer", () => {
    expect(parseModelReply('{"reply":"Connecting you now!","action":"escalate"}', on(false))).toEqual({
      reply: "Would you like me to connect you to a team member?",
      action: "offer_human",
    });
    expect(parseModelReply('{"reply":"Connecting you now!","action":"escalate"}', on(true))).toEqual({
      reply: "Connecting you now!",
      action: "escalate",
    });
  });

  it("ignores actions when handoff is off", () => {
    expect(
      parseModelReply('{"reply":"ok","action":"offer_human"}', { enabled: false, offered: false }).action,
    ).toBe("none");
  });

  it("uses plain text as the reply when the model skips JSON", () => {
    expect(parseModelReply("We open at 6am.", on())).toEqual({ reply: "We open at 6am.", action: "none" });
    expect(parseModelReply('{"reply":""}', on()).action).toBe("none");
  });

  it("falls back to an apology on empty output", () => {
    expect(parseModelReply(undefined, on()).reply).toMatch(/Sorry/);
  });
});
