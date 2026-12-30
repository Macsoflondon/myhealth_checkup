// Backup codes: how one is made, stored and checked.
//
// A code is 10 characters from 32 symbols (50 bits). That is too little to
// store as a fast hash: until 31/12/2026 a code was kept as unsalted SHA-256,
// which a leaked table gives up in hours. A new code is kept as
// PBKDF2-HMAC-SHA-256 with its own 16-byte salt, and the algorithm, the
// iteration count and the salt sit beside the hash, so the count can be
// raised for new codes while older ones still check.

/** No 0, O, 1 or I: a code is read from paper and typed by hand. */
export const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const CODE_LENGTH = 10;
export const CODES_PER_SET = 10;

export const PBKDF2 = "pbkdf2-sha256";
/** The format of codes made before 31/12/2026. Checked, never written. */
export const LEGACY_SHA256 = "sha256";

/** OWASP's minimum for PBKDF2-HMAC-SHA-256 (Password Storage Cheat Sheet). */
export const MIN_ITERATIONS = 210_000;
export const NEW_CODE_ITERATIONS = 210_000;
/** A stored count above this is not one this code wrote: the row is skipped. */
const MAX_ITERATIONS = 10_000_000;
const SALT_BYTES = 16;
const HASH_BITS = 256;

export interface StoredCode {
  id: string;
  code_hash: string;
  hash_algorithm: string;
  hash_iterations: number | null;
  hash_salt: string | null;
  used_at: string | null;
}

/** What store_mfa_backup_codes() takes for one code. */
export interface NewCodeHash {
  hash: string;
  salt: string;
  iterations: number;
}

const toHex = (bytes: Uint8Array): string =>
  Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");

function fromHex(hex: string): Uint8Array<ArrayBuffer> | null {
  if (hex.length % 2 !== 0 || !/^[0-9a-f]*$/.test(hex)) return null;
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i++)
    bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return bytes;
}

/** Same time whatever the two strings share. */
function sameText(a: string, b: string): boolean {
  let diff = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++)
    diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return diff === 0;
}

/**
 * What a person typed, as the code was made: upper case, no dash or space.
 * Null when it cannot be a code.
 */
export function normaliseCode(typed: string): string | null {
  const code = typed.replace(/[\s-]/g, "").toUpperCase();
  if (code.length !== CODE_LENGTH) return null;
  for (const symbol of code) if (!CODE_ALPHABET.includes(symbol)) return null;
  return code;
}

/** ABCDEFGHJK becomes ABCDE-FGHJK, as it is shown and saved. */
export const displayCode = (code: string): string =>
  `${code.slice(0, 5)}-${code.slice(5)}`;

/** One new code. 256 is a multiple of 32, so every symbol is equally likely. */
export function generateCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(CODE_LENGTH));
  return Array.from(bytes, (byte) => CODE_ALPHABET[byte % 32]).join("");
}

export async function pbkdf2Hex(
  code: string,
  salt: Uint8Array<ArrayBuffer>,
  iterations: number,
): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(code),
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations },
    key,
    HASH_BITS,
  );
  return toHex(new Uint8Array(bits));
}

async function sha256Hex(code: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(code),
  );
  return toHex(new Uint8Array(digest));
}

/** The salted slow hash of a new code, with what is needed to check it later. */
export async function hashNewCode(
  code: string,
  iterations = NEW_CODE_ITERATIONS,
): Promise<NewCodeHash> {
  if (iterations < MIN_ITERATIONS)
    throw new Error("A backup code needs at least 210,000 iterations");
  const salt = crypto.getRandomValues(new Uint8Array(SALT_BYTES));
  return {
    hash: await pbkdf2Hex(code, salt, iterations),
    salt: toHex(salt),
    iterations,
  };
}

/**
 * The stored code this one is, used or not, or null. Every stored code is
 * checked, so the time taken does not say which one matched.
 */
export async function findCode(
  stored: readonly StoredCode[],
  code: string,
): Promise<StoredCode | null> {
  let legacyHash: string | null = null;
  let found: StoredCode | null = null;
  for (const row of stored) {
    let hash: string | null = null;
    if (row.hash_algorithm === PBKDF2) {
      const salt = row.hash_salt ? fromHex(row.hash_salt) : null;
      const iterations = row.hash_iterations ?? 0;
      if (
        salt &&
        salt.length > 0 &&
        iterations >= 1 &&
        iterations <= MAX_ITERATIONS
      )
        hash = await pbkdf2Hex(code, salt, iterations);
    } else if (row.hash_algorithm === LEGACY_SHA256) {
      // LEGACY: codes made before 31/12/2026. They still redeem, so nobody is
      // locked out, and are replaced when their owner next makes new codes.
      // Remove this branch once no row has hash_algorithm = 'sha256'.
      legacyHash ??= await sha256Hex(code);
      hash = legacyHash;
    }
    if (hash !== null && sameText(hash, row.code_hash) && found === null)
      found = row;
  }
  return found;
}

/** True when an unused code is still in the old format. */
export const hasLegacyCodes = (stored: readonly StoredCode[]): boolean =>
  stored.some((row) => row.hash_algorithm === LEGACY_SHA256 && !row.used_at);
