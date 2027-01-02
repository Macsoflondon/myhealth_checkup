// Whether the key may be changed is worked out from every stored profile, not
// from the first page of them. Needs no network: the database is a fake.
import { assertEquals } from "jsr:@std/assert@1.0.19";
import { captureHandler } from "../_shared/testing/capture-handler.ts";
import {
  userToken,
  withFakeSupabase,
} from "../_shared/testing/admin-scenarios.ts";

const handler = await captureHandler(() => import("./index.ts"));

async function check(profiles: Array<Record<string, unknown>>) {
  let body: Record<string, unknown> = {};
  await withFakeSupabase(
    {},
    async () => {
      const response = await handler(
        new Request("https://test.local/encryption-status", {
          method: "POST",
          headers: { Authorization: `Bearer ${userToken("aal2")}` },
        }),
      );
      body = await response.json();
      assertEquals(response.status, 200, JSON.stringify(body));
    },
    { ENCRYPTION_KEY: "key-for-tests" },
    (url) => {
      if (!url.pathname.endsWith("/user_profiles")) return null;
      // One answer holds 1,000 rows at most, as the real service does.
      const from = Number(url.searchParams.get("offset") ?? 0);
      const asked = Number(url.searchParams.get("limit") ?? 1000);
      return Response.json(profiles.slice(from, from + Math.min(asked, 1000)));
    },
  );
  return body;
}

Deno.test(
  "an encrypted value past the first 1,000 profiles counts",
  async () => {
    const profiles: Array<Record<string, unknown>> = Array.from(
      { length: 1200 },
      (_, n) => ({ id: String(n), phone_number: null }),
    );
    const empty = await check(profiles);
    assertEquals(empty["rotation_safety"], "safe");
    // What was read, never a claim about the whole database.
    assertEquals(String(empty["verdict_reason"]).split(". ").slice(0, 2), [
      "This check found no encrypted value in the member profiles",
      "It reads no other table",
    ]);
    assertEquals(
      (empty["totals"] as Record<string, unknown>)["profiles_total"],
      1200,
    );
    profiles[1100]!["phone_number"] = "enc:AAAA";
    const holding = await check(profiles);
    assertEquals(holding["rotation_safety"], "data_at_risk");
    assertEquals(
      (holding["totals"] as Record<string, unknown>)["encrypted_rows"],
      1,
    );
  },
);

Deno.test(
  "a stored value the key cannot read is said in our words",
  async () => {
    const body = await check([
      // Long enough to hold a salt and an IV, and no real ciphertext.
      { id: "1", phone_number: `enc:${btoa("x".repeat(60))}` },
    ]);
    const probe = body["decryption_probe"] as Record<string, unknown>;
    assertEquals(
      [probe["attempted"], probe["success"], probe["error"]],
      [true, false, "The active key could not read the stored value."],
    );
  },
);

/** A value as encrypt-sensitive-data stores it, with this key. */
async function stored(secret: string): Promise<string> {
  const salt = new Uint8Array(16);
  const iv = new Uint8Array(12);
  const material = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  const key = await crypto.subtle.deriveKey(
    { name: "PBKDF2", salt, iterations: 100000, hash: "SHA-256" },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt"],
  );
  const text = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: "AES-GCM", iv },
      key,
      new TextEncoder().encode("020 7946 0000"),
    ),
  );
  return `enc:${btoa(String.fromCharCode(...salt, ...iv, ...text))}`;
}

Deno.test("one value the key reads is not called all of them", async () => {
  const body = await check([
    { id: "1", phone_number: await stored("key-for-tests") },
    { id: "2", phone_number: await stored("the key before it") },
  ]);
  assertEquals(
    (body["decryption_probe"] as Record<string, unknown>)["success"],
    true,
  );
  assertEquals(String(body["verdict_reason"]).split(". ").slice(0, 2), [
    "2 encrypted value(s) exist",
    "The active key reads the one that was tried",
  ]);
});
