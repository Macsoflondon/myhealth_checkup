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
