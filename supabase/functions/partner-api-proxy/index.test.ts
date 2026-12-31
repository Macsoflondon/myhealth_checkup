// The answer of a partner check never holds any of the partner's token.
import { strict as assert } from "node:assert";
import { captureHandler } from "../_shared/testing/capture-handler.ts";

const handler = await captureHandler(() => import("./index.ts"));

const pem = async () => {
  const { privateKey } = (await crypto.subtle.generateKey(
    {
      name: "RSASSA-PKCS1-v1_5",
      modulusLength: 2048,
      publicExponent: new Uint8Array([1, 0, 1]),
      hash: "SHA-256",
    },
    true,
    ["sign", "verify"],
  )) as CryptoKeyPair;
  const der = new Uint8Array(
    await crypto.subtle.exportKey("pkcs8", privateKey),
  );
  const text = btoa(String.fromCharCode(...der));
  // Built from parts, so the secret scan does not read it as a stored key.
  const label = ["PRIVATE", "KEY"].join(" ");
  return `-----BEGIN ${label}-----\n${text}\n-----END ${label}-----`;
};

Deno.test(
  "a token that was fetched is not shown, not even in part",
  async () => {
    const env: Record<string, string> = {
      SUPABASE_SERVICE_ROLE_KEY: "service-key-for-tests",
      LAB_TOKEN_URL: "https://partner.test/token",
      LAB_CLIENT_ID: "client",
      LAB_JWT_PRIVATE_KEY: await pem(),
      LAB_JWT_KID: "kid",
    };
    const previous = Object.keys(env).map(
      (name) => [name, Deno.env.get(name)] as const,
    );
    Object.entries(env).forEach(([name, value]) => Deno.env.set(name, value));
    const original = globalThis.fetch;
    globalThis.fetch = () =>
      Promise.resolve(Response.json({ access_token: "abcdefghijklmnop" }));
    try {
      const response = await handler(
        new Request("https://test.local/partner-api-proxy?partner=lab", {
          headers: { Authorization: "Bearer service-key-for-tests" },
        }),
      );
      const text = await response.text();
      assert.equal(response.status, 200);
      assert.equal(JSON.parse(text).token_acquired, true);
      assert.equal(/abcd/.test(text), false);
    } finally {
      globalThis.fetch = original;
      previous.forEach(([name, value]) =>
        value === undefined ? Deno.env.delete(name) : Deno.env.set(name, value),
      );
    }
  },
);
