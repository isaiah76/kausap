import { describe, it, expect } from "vitest";
import { computeLaunchSteps, countDone } from "./launchProgress";

describe("launch progress", () => {
  it("is empty with no data", () => {
    expect(countDone(computeLaunchSteps({}))).toEqual({ completed: 0, total: 4 });
  });

  it("counts each finished step", () => {
    const steps = computeLaunchSteps({
      pages: [{ id: "p" } as any],
      agent: { instructions: "Be nice" },
      documents: [{ id: "d" } as any],
      usage: { messagesUsed: 3 },
    });
    expect(steps).toEqual({ connect_fb: true, setup_agent: true, upload_knowledge: true, test_playground: true });
    expect(countDone(steps).completed).toBe(4);
  });

  it("ignores blank instructions", () => {
    expect(computeLaunchSteps({ agent: { instructions: "   " } }).setup_agent).toBe(false);
    expect(computeLaunchSteps({ agent: { instructions: null } }).setup_agent).toBe(false);
  });
});
