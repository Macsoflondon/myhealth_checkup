import {
  assertEquals,
  assertExists,
  assertMatch,
} from "https://deno.land/std@0.224.0/assert/mod.ts";
import { liveTest } from "../_shared/testing/live-test.ts";

// The function is retired (2026-12-12). verify_jwt stays on, so the gateway
// answers 401 without a valid token and the stub answers 410 with one.
// Public project URL and publishable key; env values win when present.
const SUPABASE_URL =
  Deno.env.get("VITE_SUPABASE_URL") ??
  "https://clvuioagsgfadynuvodj.supabase.co";
const SUPABASE_ANON_KEY =
  Deno.env.get("VITE_SUPABASE_PUBLISHABLE_KEY") ??
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImNsdnVpb2Fnc2dmYWR5bnV2b2RqIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NTI1MDQ1MDcsImV4cCI6MjA2ODA4MDUwN30.N_ddGrc6YhEYnINwofAI-SNOtsxZr5D-dLVuA5TZEBM";
const FUNCTION_URL = `${SUPABASE_URL}/functions/v1/send-test-notification`;
const RETIRED_MESSAGE =
  "Retired 2026-12-12. Test notifications are no longer offered.";

const post = (body: unknown) =>
  fetch(FUNCTION_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      apikey: SUPABASE_ANON_KEY,
      Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
    },
    body: JSON.stringify(body),
  });

liveTest(
  "send-test-notification: OPTIONS returns CORS headers",
  async () => {
    const res = await fetch(FUNCTION_URL, { method: "OPTIONS" });
    assertEquals(res.status, 200);
    assertEquals(res.headers.get("access-control-allow-origin"), "*");
    assertExists(res.headers.get("access-control-allow-headers"));
    await res.text();
  },
  [],
);

liveTest(
  "send-test-notification: POST answers 410 Retired",
  async () => {
    const res = await post({ type: "email", notificationType: "test_results" });
    assertEquals(res.status, 410);
    assertMatch(res.headers.get("content-type") || "", /application\/json/);
    assertEquals(await res.json(), { error: RETIRED_MESSAGE });
  },
  [],
);

liveTest(
  "send-test-notification: 410 response carries CORS headers",
  async () => {
    const res = await post({ type: "sms", notificationType: "price_drop" });
    assertEquals(res.status, 410);
    assertEquals(res.headers.get("access-control-allow-origin"), "*");
    await res.text();
  },
  [],
);

liveTest(
  "send-test-notification: GET also answers 410",
  async () => {
    const res = await fetch(FUNCTION_URL, {
      headers: {
        apikey: SUPABASE_ANON_KEY,
        Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
      },
    });
    assertEquals(res.status, 410);
    assertEquals(await res.json(), { error: RETIRED_MESSAGE });
  },
  [],
);
