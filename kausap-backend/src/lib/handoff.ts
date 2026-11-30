import type { ChatStatus } from "@prisma/client";

// What the model decided to do about a customer who may want a person:
//   offer_human  the customer asked for a person; the reply asks "connect you?"
//   escalate     the customer said yes to that offer; hand the chat to a human
//   none         everything else (including declining the offer)
export type HandoffAction = "none" | "offer_human" | "escalate";

export interface HandoffContext {
  enabled: boolean;
  /** The bot's previous message offered to connect a person. */
  offered: boolean;
}

export const OFFER_REPLY = "Would you like me to connect you to a team member?";

/** Clamps the model's answer to what is allowed in the current state. */
export function normalizeAction(action: unknown, handoff: HandoffContext): HandoffAction {
  if (!handoff.enabled) return "none";
  if (action === "offer_human") return "offer_human";
  // Escalating without an offer would skip the customer's confirmation, so ask first.
  if (action === "escalate") return handoff.offered ? "escalate" : "offer_human";
  return "none";
}

export function nextSessionState(
  current: { status: ChatStatus },
  action: HandoffAction,
): { status: ChatStatus; handoffOffered: boolean } {
  if (action === "escalate") return { status: "HUMAN_HANDOFF", handoffOffered: false };
  return { status: current.status, handoffOffered: action === "offer_human" };
}
