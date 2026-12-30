import { strict as assert } from "node:assert";
import {
  CODE_ALPHABET,
  displayCode,
  findCode,
  generateCode,
  hashNewCode,
  hasLegacyCodes,
  LEGACY_SHA256,
  MIN_ITERATIONS,
  NEW_CODE_ITERATIONS,
  normaliseCode,
  PBKDF2,
  pbkdf2Hex,
  type StoredCode,
} from "./codes.ts";

const sha256Hex = async (text: string) =>
  Array.from(
    new Uint8Array(
      await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)),
    ),
    (byte) => byte.toString(16).padStart(2, "0"),
  ).join("");

const stored = (id: string, extra: Partial<StoredCode>): StoredCode => ({
  id,
  code_hash: "",
  hash_algorithm: PBKDF2,
  hash_iterations: null,
  hash_salt: null,
  used_at: null,
  ...extra,
});
const newFormat = async (id: string, code: string, iterations = 1000) => {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return stored(id, {
    code_hash: await pbkdf2Hex(code, salt, iterations),
    hash_iterations: iterations,
    hash_salt: Array.from(salt, (b) => b.toString(16).padStart(2, "0")).join(
      "",
    ),
  });
};

Deno.test("PBKDF2-HMAC-SHA-256 matches the published test vector", async () => {
  // RFC 7914, section 11: P = "passwd", S = "salt", c = 1 (first 32 bytes).
  assert.equal(
    await pbkdf2Hex("passwd", new Uint8Array([0x73, 0x61, 0x6c, 0x74]), 1),
    "55ac046e56e3089fec1691c22544b605f94185216dde0465e68b9d57c20dacbc",
  );
});

Deno.test("a new code is 10 symbols a person can read from paper", () => {
  const codes = new Set(Array.from({ length: 200 }, generateCode));
  assert.equal(codes.size, 200);
  for (const code of codes) {
    assert.equal(code.length, 10);
    for (const symbol of code) assert.ok(CODE_ALPHABET.includes(symbol));
    assert.ok(!/[01IO]/.test(code));
  }
  assert.equal(displayCode("ABCDEFGHJK"), "ABCDE-FGHJK");
});

Deno.test("what a person types is read as the code was made", () => {
  assert.equal(normaliseCode(" abcde-fghjk "), "ABCDEFGHJK");
  assert.equal(normaliseCode("ABCDE FGHJK"), "ABCDEFGHJK");
  for (const typed of [
    "",
    "ABCDE-FGHJ",
    "ABCDE-FGHJKL",
    "ABCDE-FGHJ0",
    "ABCDE—FGHJK",
    "ABCDE|FGHJK",
  ])
    assert.equal(normaliseCode(typed), null, typed);
});

Deno.test(
  "a new code is stored as a salted slow hash, with its parameters",
  async () => {
    assert.ok(NEW_CODE_ITERATIONS >= 210_000);
    assert.equal(MIN_ITERATIONS, 210_000);
    const first = await hashNewCode("ABCDEFGHJK");
    const second = await hashNewCode("ABCDEFGHJK");
    assert.ok(first.iterations >= 210_000);
    assert.match(first.salt, /^[0-9a-f]{32}$/);
    assert.match(first.hash, /^[0-9a-f]{64}$/);
    // Its own salt each time: the same code never stores the same hash twice.
    assert.notEqual(first.salt, second.salt);
    assert.notEqual(first.hash, second.hash);
    assert.notEqual(first.hash, await sha256Hex("ABCDEFGHJK"));
    await assert.rejects(() => hashNewCode("ABCDEFGHJK", 209_999));
  },
);

Deno.test("a code is found among stored codes of both formats", async () => {
  const rows = [
    await newFormat("new-1", "AAAAAAAAAA"),
    await newFormat("new-2", "BBBBBBBBBB", 2000),
    stored("old-1", {
      code_hash: await sha256Hex("CCCCCCCCCC"),
      hash_algorithm: LEGACY_SHA256,
    }),
  ];
  assert.equal((await findCode(rows, "AAAAAAAAAA"))?.id, "new-1");
  assert.equal((await findCode(rows, "BBBBBBBBBB"))?.id, "new-2");
  assert.equal((await findCode(rows, "CCCCCCCCCC"))?.id, "old-1");
  assert.equal(await findCode(rows, "DDDDDDDDDD"), null);
  assert.equal(await findCode([], "AAAAAAAAAA"), null);
});

Deno.test(
  "a stored code with parameters nobody wrote matches nothing",
  async () => {
    const good = await newFormat("good", "AAAAAAAAAA");
    for (const broken of [
      { ...good, hash_salt: null },
      { ...good, hash_salt: "zz" },
      { ...good, hash_salt: "" },
      { ...good, hash_iterations: null },
      { ...good, hash_iterations: 0 },
      { ...good, hash_iterations: 99_999_999 },
      { ...good, hash_algorithm: "md5" },
      // The unsalted hash of the code, labelled as the new format.
      { ...good, code_hash: await sha256Hex("AAAAAAAAAA") },
    ])
      assert.equal(await findCode([broken], "AAAAAAAAAA"), null);
  },
);

Deno.test(
  "an unused code in the old format is reported, a used one is not",
  async () => {
    const old = stored("old", { hash_algorithm: LEGACY_SHA256 });
    assert.equal(hasLegacyCodes([old]), true);
    assert.equal(
      hasLegacyCodes([{ ...old, used_at: "2026-12-31T00:00:00Z" }]),
      false,
    );
    assert.equal(hasLegacyCodes([await newFormat("new", "AAAAAAAAAA")]), false);
    assert.equal(hasLegacyCodes([]), false);
  },
);
