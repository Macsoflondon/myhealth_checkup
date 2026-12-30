// The one place that reads a caller's address and decides what a limit by
// address counts. No imports, so the functions and the site share this file.

/** Only infrastructure-overwritten headers may identify the client. */
export function clientIp(headers: Headers): string | null {
  for (const name of ["cf-connecting-ip", "x-real-ip"]) {
    const value = headers.get(name)?.trim();
    if (!value) continue;
    if (isIpLiteral(value)) return value;
  }
  return null;
}

function isIpLiteral(value: string): boolean {
  if (/^(?:0|[1-9]\d{0,2})(?:\.(?:0|[1-9]\d{0,2})){3}$/.test(value)) {
    return value.split(".").every((part) => Number(part) <= 255);
  }
  if (!value.includes(":") || !/^[\da-f:.]+$/i.test(value)) return false;
  try {
    // WHATWG URL validates compressed IPv6 and embedded IPv4 without Node APIs.
    return new URL(`http://[${value}]/`).hostname.startsWith("[");
  } catch {
    return false;
  }
}

/** The eight 16-bit groups of an IPv6 address, or null when it is not one. */
function ipv6Groups(ip: string): number[] | null {
  let host: string;
  try {
    // The URL parser writes every IPv6 address one way: lower case, the
    // longest run of zeros as "::", an embedded IPv4 address as two groups.
    host = new URL(`http://[${ip}]/`).hostname;
  } catch {
    return null;
  }
  if (!host.startsWith("[") || !host.endsWith("]")) return null;
  const [head = "", tail] = host.slice(1, -1).split("::");
  const left = head ? head.split(":") : [];
  const right = tail ? tail.split(":") : [];
  if (tail === undefined && left.length !== 8) return null;
  const groups = [
    ...left,
    ...Array<string>(Math.max(0, 8 - left.length - right.length)).fill("0"),
    ...right,
  ].map((group) => Number.parseInt(group, 16));
  return groups.length === 8 &&
    groups.every((group) => group >= 0 && group <= 0xffff)
    ? groups
    : null;
}

/**
 * The part of an address that one caller holds, which is what a limit by
 * address must count. An IPv4 address is one caller. An IPv6 connection is
 * given a whole /64, 2^64 addresses to use as it likes, so the caller is the
 * /64: the first four groups. Keyed on the whole address, a limit let one
 * home connection make as many callers as it wanted. An IPv4 address written
 * as IPv6 (::ffff:192.0.2.1) is that IPv4 address.
 */
export function rateLimitAddress(ip: string): string {
  if (!ip.includes(":")) return ip;
  const groups = ipv6Groups(ip);
  if (!groups) return ip;
  const mappedIpv4 =
    groups.slice(0, 5).every((group) => group === 0) && groups[5] === 0xffff;
  if (mappedIpv4) {
    const high = groups[6] ?? 0;
    const low = groups[7] ?? 0;
    return `${high >> 8}.${high & 255}.${low >> 8}.${low & 255}`;
  }
  return `${groups
    .slice(0, 4)
    .map((group) => group.toString(16))
    .join(":")}::/64`;
}

/**
 * The trusted address as a limit counts it, or null when there is none.
 * Every limit by address starts here, never from clientIp.
 */
export function clientRateAddress(headers: Headers): string | null {
  const ip = clientIp(headers);
  return ip === null ? null : rateLimitAddress(ip);
}
