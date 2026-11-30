import { describe, it, expect } from "vitest";
import { formatBytes, formatDate } from "./format";
import { getUsagePercent } from "./usage";

describe("format", () => {
  it("formats bytes", () => {
    expect(formatBytes(null)).toBe("—");
    expect(formatBytes(512)).toBe("512 B");
    expect(formatBytes(2048)).toBe("2.0 KB");
    expect(formatBytes(5 * 1024 * 1024)).toBe("5.0 MB");
  });

  it("formats dates and tolerates bad input", () => {
    expect(formatDate(undefined)).toBe("—");
    expect(formatDate("not a date")).toBe("—");
    expect(formatDate("2026-11-30T00:00:00Z")).toMatch(/2026/);
  });

  it("clamps usage percent", () => {
    expect(getUsagePercent(null)).toBe(0);
    expect(getUsagePercent({ messagesUsed: 50, messageLimit: 100 })).toBe(50);
    expect(getUsagePercent({ messagesUsed: 500, messageLimit: 100 })).toBe(100);
    expect(getUsagePercent({ messagesUsed: 5, messageLimit: 0 })).toBe(0);
  });
});
