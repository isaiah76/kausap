import { describe, it, expect } from "vitest";
import { assertSafeUrl, isBlockedAddress, safeFetchText, UnsafeUrlError } from "../lib/safeFetch.js";

describe("isBlockedAddress", () => {
  it.each([
    "127.0.0.1",
    "10.1.2.3",
    "172.16.0.5",
    "172.31.255.255",
    "192.168.1.1",
    "169.254.169.254", // cloud metadata
    "100.64.0.1",
    "0.0.0.0",
    "::1",
    "fe80::1",
    "fd00::1",
    "::ffff:127.0.0.1", // IPv4 hidden inside IPv6
  ])("blocks %s", (ip) => expect(isBlockedAddress(ip)).toBe(true));

  it.each(["8.8.8.8", "1.1.1.1", "172.32.0.1", "93.184.216.34", "2606:4700:4700::1111"])(
    "allows public %s",
    (ip) => expect(isBlockedAddress(ip)).toBe(false),
  );
});

describe("assertSafeUrl", () => {
  it.each([
    "file:///etc/passwd",
    "ftp://example.com/x",
    "http://localhost/",
    "http://api.localhost/",
    "http://127.0.0.1/",
    "http://[::1]/",
    "http://169.254.169.254/latest/meta-data/",
    "http://redis.internal/",
    "http://example.com:6379/",
    "http://user:pass@example.com/",
    "not a url",
  ])("rejects %s", (url) => expect(() => assertSafeUrl(url)).toThrow(UnsafeUrlError));

  it("accepts normal public URLs", () => {
    expect(assertSafeUrl("https://example.com/menu").hostname).toBe("example.com");
    expect(assertSafeUrl("http://example.com:80/").port).toBe("");
  });
});

describe("safeFetchText", () => {
  it("refuses private targets before connecting", async () => {
    await expect(safeFetchText("http://127.0.0.1/")).rejects.toThrow(UnsafeUrlError);
    await expect(safeFetchText("http://10.0.0.5/admin")).rejects.toThrow(UnsafeUrlError);
  });
});
