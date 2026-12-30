import { providerForHost } from "./affiliate-config";
import {
  AFFILIATE_CLICK_ENDPOINT,
  type AffiliatePlacement,
} from "./affiliate-tracking";

/**
 * The three click limits. The endpoint passes them to the database
 * (affiliate_click_admit) and the Clicks screen shows them, so they are
 * written here once.
 */
/** The per-address window. affiliate_click_admit counts in this length. */
export const AFFILIATE_WINDOW_MINUTES = 10;
/** Past this many clicks in the window, an address's clicks are labelled "burst". */
export const AFFILIATE_CLICKS_PER_WINDOW = 20;
/** Past this many in the window, an address's clicks are not recorded. */
export const AFFILIATE_ADDRESS_CAP = 200;
/** Past this many recorded in an hour, from all addresses, none is recorded. */
export const AFFILIATE_HOURLY_CAP = 600;

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isCatalogueTestId(v: unknown): v is string {
  return typeof v === "string" && UUID_RE.test(v);
}

/**
 * Accepts a catalogue URL only when it is https and its host is one of the
 * hosts configured for the provider that owns the test. A host that belongs
 * to no configured provider is refused too, so a tampered or mis-scraped
 * catalogue row cannot send visitors to an unknown site. Request-supplied
 * URLs never reach here.
 */
export function verifiedProviderUrl(
  catalogueUrl: string | null | undefined,
  providerId: string,
): URL | null {
  if (!catalogueUrl) return null;
  try {
    const url = new URL(catalogueUrl);
    if (url.protocol !== "https:") return null;
    if (url.username || url.password) return null;
    if (providerForHost(url.hostname) !== providerId) return null;
    return url;
  } catch {
    return null;
  }
}

/** Same-origin tracked link: the server resolves the destination itself. */
export function trackedClickHref(
  testId: string,
  placement: AffiliatePlacement,
  sourcePage: string,
): string {
  const q = new URLSearchParams({
    test: testId,
    pl: placement,
    src: sourcePage,
  });
  return `${AFFILIATE_CLICK_ENDPOINT}?${q.toString()}`;
}

/**
 * The part of an address that stands for one visitor. A home or phone line is
 * given a whole IPv6 network (the first 64 bits) and a device may change the
 * rest as often as it likes, so counting full IPv6 addresses counts nothing.
 */
export function visitorNetwork(ip: string): string {
  if (!ip.includes(":")) return ip;
  let host: string;
  try {
    // The URL parser writes every form of one address the same way, in hex.
    host = new URL(`http://[${ip}]/`).hostname.slice(1, -1);
  } catch {
    return ip;
  }
  const mapped = /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(host);
  if (mapped) {
    // An IPv4 address written as IPv6 is that IPv4 address.
    return [mapped[1], mapped[2]]
      .flatMap((part) => {
        const n = parseInt(part ?? "0", 16);
        return [n >> 8, n & 255];
      })
      .join(".");
  }
  const [head = "", tail = ""] = host.split("::");
  const left = head ? head.split(":") : [];
  const right = tail ? tail.split(":") : [];
  const groups = host.includes("::")
    ? [...left, ...Array(8 - left.length - right.length).fill("0"), ...right]
    : left;
  return `${groups.slice(0, 4).join(":")}::/64`;
}

/** Salted, day-rotating SHA-256 of the address. The raw IP is never stored. */
export async function hashVisitor(
  ip: string,
  secret: string,
  now: Date = new Date(),
): Promise<string> {
  const day = now.toISOString().slice(0, 10);
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(`${day}|${ip}`),
  );
  return Array.from(new Uint8Array(sig), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
}
