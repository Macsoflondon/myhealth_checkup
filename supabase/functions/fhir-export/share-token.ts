// Grant rows are owner-writable, so a sharing link carries its own expiry,
// signed with the server-only key and bound to the owner. Editing expires_at in
// the database can shorten a link but never extend it.
const DOMAIN = "mhc:fhir-share:v1";
export const MAX_SHARE_DAYS = 90;

const hex = (bytes: Uint8Array) =>
  Array.from(bytes)
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");

async function signingKey(secret: string): Promise<CryptoKey> {
  if (!secret) throw new Error("Share signing unavailable");
  return crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"],
  );
}

const payload = (userId: string, nonce: string, expiry: string) =>
  new TextEncoder().encode(JSON.stringify([DOMAIN, userId, nonce, expiry]));

/** 64 hex random, 8 hex expiry (Unix seconds), 64 hex signature. */
export async function createShareToken(
  userId: string,
  expiresAtMs: number,
  secret: string,
): Promise<string> {
  const nonce = hex(crypto.getRandomValues(new Uint8Array(32)));
  const expiry = Math.floor(expiresAtMs / 1000)
    .toString(16)
    .padStart(8, "0");
  const signature = await crypto.subtle.sign(
    "HMAC",
    await signingKey(secret),
    payload(userId, nonce, expiry),
  );
  return `${nonce}${expiry}${hex(new Uint8Array(signature))}`;
}

export async function checkShareToken(
  token: string,
  userId: string,
  secret: string,
  nowMs = Date.now(),
): Promise<"valid" | "expired" | "unverified"> {
  const parts = token.match(/^([a-f0-9]{64})([a-f0-9]{8})([a-f0-9]{64})$/);
  if (!parts) return "unverified";
  const [, nonce, expiry, proof] = parts;
  try {
    const signature = Uint8Array.from(proof.match(/../g) ?? [], (pair) =>
      parseInt(pair, 16),
    );
    const genuine = await crypto.subtle.verify(
      "HMAC",
      await signingKey(secret),
      signature,
      payload(userId, nonce, expiry),
    );
    if (!genuine) return "unverified";
  } catch {
    return "unverified";
  }
  return parseInt(expiry, 16) * 1000 > nowMs ? "valid" : "expired";
}
