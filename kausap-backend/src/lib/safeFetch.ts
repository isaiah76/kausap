import dns from "node:dns";
import http from "node:http";
import https from "node:https";
import net from "node:net";

// Fetches user-supplied URLs without letting them reach our own network:
// website and Google Sheet imports take a URL straight from the dashboard, so
// "http://169.254.169.254/..." or "http://localhost:6379" must never connect.
// Addresses are checked at connect time (not in a separate lookup), so a DNS
// answer cannot change between the check and the connection.

export class UnsafeUrlError extends Error {}
export class FetchTooLargeError extends Error {}
export class UnexpectedContentError extends Error {}

const blocked = new net.BlockList();
for (const [net4, prefix] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["224.0.0.0", 4],
  ["240.0.0.0", 4],
] as const) {
  blocked.addSubnet(net4, prefix, "ipv4");
}
// IPv4-mapped IPv6 addresses (::ffff:a.b.c.d) are matched by the IPv4 rules above.
for (const [net6, prefix] of [
  ["::", 128],
  ["::1", 128],
  ["fc00::", 7],
  ["fe80::", 10],
  ["ff00::", 8],
] as const) {
  blocked.addSubnet(net6, prefix, "ipv6");
}

export function isBlockedAddress(address: string): boolean {
  const family = net.isIPv6(address) ? "ipv6" : "ipv4";
  return blocked.check(address, family);
}

const ALLOWED_PORTS = new Set(["", "80", "443"]);

/** Validates scheme, port and (for IP-literal hosts) the address. Returns the parsed URL. */
export function assertSafeUrl(raw: string): URL {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new UnsafeUrlError("That is not a valid URL.");
  }

  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new UnsafeUrlError("Only http and https URLs can be imported.");
  }
  if (url.username || url.password) {
    throw new UnsafeUrlError("URLs with a username or password are not allowed.");
  }
  if (!ALLOWED_PORTS.has(url.port)) {
    throw new UnsafeUrlError("Only the standard web ports (80 and 443) are allowed.");
  }

  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".internal")) {
    throw new UnsafeUrlError("That address is not allowed.");
  }
  if (net.isIP(host) && isBlockedAddress(host)) {
    throw new UnsafeUrlError("That address is not allowed.");
  }
  return url;
}

// Used instead of the default DNS lookup: rejects the connection if ANY
// resolved address is private, and connects only to the addresses it checked.
const safeLookup = ((hostname: string, options: any, callback: any) => {
  dns.lookup(hostname, { ...options, all: true }, (err, addresses) => {
    if (err) return callback(err);
    const list = addresses as unknown as dns.LookupAddress[];
    if (!list.length || list.some((a) => isBlockedAddress(a.address))) {
      return callback(new UnsafeUrlError("That address is not allowed."));
    }
    if (options?.all) return callback(null, list);
    callback(null, list[0].address, list[0].family);
  });
}) as any;

export interface SafeFetchOptions {
  maxBytes?: number;
  timeoutMs?: number;
  maxRedirects?: number;
  /** Content-Type must match, e.g. /^text\// */
  contentTypes?: RegExp;
}

export interface SafeFetchResult {
  url: string; // final URL after redirects
  contentType: string;
  text: string;
}

export async function safeFetchText(
  rawUrl: string,
  { maxBytes = 2 * 1024 * 1024, timeoutMs = 10_000, maxRedirects = 3, contentTypes }: SafeFetchOptions = {},
): Promise<SafeFetchResult> {
  let url = assertSafeUrl(rawUrl);

  for (let hop = 0; hop <= maxRedirects; hop++) {
    const response = await requestOnce(url, maxBytes, timeoutMs);

    if (response.status >= 300 && response.status < 400 && response.location) {
      url = assertSafeUrl(new URL(response.location, url).toString());
      continue;
    }

    if (response.status < 200 || response.status >= 300) {
      throw new Error(`The site answered with HTTP ${response.status}.`);
    }
    if (contentTypes && !contentTypes.test(response.contentType)) {
      throw new UnexpectedContentError(
        `Unexpected content type "${response.contentType || "unknown"}".`,
      );
    }
    return { url: url.toString(), contentType: response.contentType, text: response.body };
  }

  throw new Error("Too many redirects.");
}

function requestOnce(url: URL, maxBytes: number, timeoutMs: number) {
  return new Promise<{ status: number; location?: string; contentType: string; body: string }>(
    (resolve, reject) => {
      const client = url.protocol === "https:" ? https : http;
      const req = client.request(
        url,
        {
          method: "GET",
          lookup: safeLookup,
          headers: {
            "User-Agent": "KausapBot/1.0 (+knowledge import)",
            Accept: "text/html,text/csv,text/plain;q=0.9,*/*;q=0.1",
            "Accept-Encoding": "identity",
          },
        },
        (res) => {
          const status = res.statusCode ?? 0;
          const contentType = String(res.headers["content-type"] ?? "").toLowerCase();

          if (status >= 300 && status < 400) {
            res.resume();
            return resolve({ status, location: res.headers.location, contentType, body: "" });
          }

          const chunks: Buffer[] = [];
          let size = 0;
          res.on("data", (chunk: Buffer) => {
            size += chunk.length;
            if (size > maxBytes) {
              req.destroy(new FetchTooLargeError("That page is too large to import."));
              return;
            }
            chunks.push(chunk);
          });
          res.on("end", () =>
            resolve({ status, contentType, body: Buffer.concat(chunks).toString("utf8") }),
          );
          res.on("error", reject);
        },
      );
      req.setTimeout(timeoutMs, () => req.destroy(new Error("The site took too long to answer.")));
      req.on("error", reject);
      req.end();
    },
  );
}
