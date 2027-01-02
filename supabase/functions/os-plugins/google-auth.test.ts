// The access token for Google: kept for one key, and never for another.
import { assertEquals, assertRejects } from "jsr:@std/assert@1.0.19";
import {
  clearGoogleTokenCache,
  googleAccessToken,
} from "./adapters/google-auth.ts";
import { ConfigError } from "./adapters/types.ts";
import type { Http } from "./lib/http.ts";

/** A key made here, in the file form Google issues. */
async function keyFile(over: Record<string, unknown> = {}): Promise<string> {
  const pair = await crypto.subtle.generateKey(
    {
      name: "RSASSA-PKCS1-v1_5",
      modulusLength: 2048,
      publicExponent: new Uint8Array([1, 0, 1]),
      hash: "SHA-256",
    },
    true,
    ["sign", "verify"],
  );
  const der = new Uint8Array(
    await crypto.subtle.exportKey("pkcs8", pair.privateKey),
  );
  const body = btoa(Array.from(der, (b) => String.fromCharCode(b)).join(""));
  const line = (word: string) => `-----${word} PRIVATE ${"KEY"}-----`;
  return JSON.stringify({
    type: "service_account",
    client_email: "reader@project.example.test",
    private_key: `${line("BEGIN")}\n${body}\n${line("END")}\n`,
    ...over,
  });
}

/** Google's token address: a new token for each request it is sent. */
function google() {
  const asked: string[] = [];
  const http: Http = {
    json: <T>(url: string) => {
      asked.push(url);
      return Promise.resolve({
        access_token: `token-${asked.length}`,
        expires_in: 3600,
      } as T);
    },
    raw: () => Promise.reject(new Error("not used")),
  };
  return { asked, http };
}

Deno.test(
  "google token: kept for the same key and asked again for a replaced one",
  async () => {
    clearGoogleTokenCache();
    const { asked, http } = google();
    const now = new Date();
    const old = await keyFile();
    assertEquals(await googleAccessToken(http, old, ["a"], now), "token-1");
    assertEquals(await googleAccessToken(http, old, ["a"], now), "token-1");
    // The same account with a new key: the old key's token says nothing of it.
    const replaced = await keyFile();
    assertEquals(
      await googleAccessToken(http, replaced, ["a"], now),
      "token-2",
    );
    assertEquals(await googleAccessToken(http, old, ["b"], now), "token-3");
    const late = new Date(now.getTime() + 3_590_000);
    assertEquals(await googleAccessToken(http, old, ["a"], late), "token-4");
    assertEquals(asked.length, 4);
    clearGoogleTokenCache();
  },
);

Deno.test(
  "google token: a key that names another token address is refused before anything is sent",
  async () => {
    clearGoogleTokenCache();
    const { asked, http } = google();
    for (const token_uri of [
      "https://example.test/token",
      "http://oauth2.googleapis.com/token",
      "https://oauth2.googleapis.com.example.test/token",
      "https://oauth2.googleapis.com@example.test/token",
    ])
      await assertRejects(
        async () =>
          await googleAccessToken(http, await keyFile({ token_uri }), ["a"]),
        ConfigError,
        "not a Google address",
      );
    assertEquals(asked, []);
  },
);
