// What becomes of a recovery token when its email is accepted, refused or
// cannot be sent. Runs the deployed handler against a fake database and a
// fake Resend, so it needs no network.
import { assert, assertEquals } from "jsr:@std/assert@1.0.19";
import { captureHandler } from "../_shared/testing/capture-handler.ts";
import {
  USER_ID,
  userToken,
  withFakeSupabase,
} from "../_shared/testing/admin-scenarios.ts";

const handler = await captureHandler(() => import("./index.ts"));
const TARGET = {
  id: "22222222-2222-4222-8222-222222222222",
  email: "locked-out@example.test",
};
const NOT_VERIFIED = {
  status: 403,
  body: {
    message:
      "The myhealthcheckup.co.uk domain is not verified. Please, add and verify your domain",
  },
};
const OWNER_ONLY = {
  status: 403,
  body: {
    message:
      "You can only send testing emails to your own email address (owner@example.com).",
  },
};
const ACCEPTED = { status: 200, body: { id: "mail" } };

interface Write {
  table: string;
  method: string;
  filter: string;
  body: Record<string, unknown>;
}

const sha256Hex = async (value: string): Promise<string> =>
  Array.from(
    new Uint8Array(
      await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)),
    ),
    (b) => b.toString(16).padStart(2, "0"),
  ).join("");

async function issue(
  resend: Array<{ status: number; body: unknown }>,
  resendKey: string | null = "key-for-tests",
) {
  const writes: Write[] = [];
  const mails: Array<Record<string, unknown>> = [];
  let answered: { status: number; body: Record<string, unknown> } | undefined;
  await withFakeSupabase(
    {},
    async () => {
      // Read the bodies before the shared fake answers.
      const fake = globalThis.fetch;
      globalThis.fetch = async (input, init) => {
        const url = new URL(
          input instanceof Request ? input.url : String(input),
        );
        const method = init?.method ?? "GET";
        if (url.hostname === "api.resend.com")
          mails.push(JSON.parse(String(init?.body)));
        else if (method !== "GET" && url.pathname.includes("/rest/v1/"))
          writes.push({
            table: url.pathname.split("/").pop() ?? "",
            method,
            filter: decodeURIComponent(url.search),
            body: JSON.parse(String(init?.body)),
          });
        return await fake(input, init);
      };
      try {
        const response = await handler(
          new Request("https://test.local/admin-recovery", {
            method: "POST",
            headers: { Authorization: `Bearer ${userToken("aal2")}` },
            body: JSON.stringify({ action: "issue", email: TARGET.email }),
          }),
        );
        answered = { status: response.status, body: await response.json() };
      } finally {
        globalThis.fetch = fake;
      }
    },
    { RESEND_API_KEY: resendKey },
    (url, method) => {
      if (url.hostname === "api.resend.com") {
        const reply = resend[Math.min(mails.length, resend.length) - 1]!;
        return Response.json(reply.body, { status: reply.status });
      }
      if (url.pathname.endsWith("/admin/users"))
        return Response.json({ users: [TARGET] });
      if (
        url.pathname.endsWith("/admin_recovery_tokens") ||
        url.pathname.endsWith("/alert_deliveries")
      )
        return new Response(null, { status: method === "POST" ? 201 : 204 });
      return null;
    },
  );
  const tokens = writes.filter((w) => w.table === "admin_recovery_tokens");
  const created = tokens.find((w) => w.method === "POST")?.body;
  return {
    ...answered!,
    mails,
    created,
    /** Tokens marked as used, by the filter that chose them. */
    burned: tokens
      .filter(
        (w) =>
          w.method === "PATCH" && Date.parse(String(w.body["used_at"])) > 0,
      )
      .map((w) => w.filter),
    /** Tokens ended early because a newer one replaced them. */
    replaced: tokens
      .filter((w) => w.method === "PATCH" && "expires_at" in w.body)
      .map((w) => w.filter),
    deliveries: writes
      .filter((w) => w.table === "alert_deliveries")
      .map((w) => w.body),
    everything: JSON.stringify([answered, writes]),
  };
}

/** The token as the email carries it. */
const emailedToken = (mail: Record<string, unknown> | undefined): string =>
  /Token: ([0-9a-f]{64})/.exec(String(mail?.["text"]))?.[1] ?? "";

Deno.test(
  "a refused email burns its own token, names the cause and keeps the earlier token",
  async () => {
    // Today's state: the domain is not verified and the target is not the
    // owner of the Resend account.
    const result = await issue([NOT_VERIFIED, OWNER_ONLY]);
    assertEquals(result.status, 502);
    assertEquals(result.body, {
      error:
        "The recovery email was not sent, so no token was issued: the sending domain is not verified in Resend, which then accepts email only for the address that owns the Resend account.",
    });
    // Both senders were tried, the real domain first.
    assertEquals(
      result.mails.map((mail) => mail["from"]),
      [
        "YourHealth Checkup <support@myhealthcheckup.co.uk>",
        "YourHealth Checkup <onboarding@resend.dev>",
      ],
    );
    // Only the token nobody received is burned: an earlier one still works.
    assertEquals(result.burned, [
      `?token_hash=eq.${result.created?.["token_hash"]}`,
    ]);
    assertEquals(result.replaced, []);
    assertEquals(result.deliveries, [
      {
        alert_type: "admin_recovery",
        subject: "Your administrator recovery token",
        outcome: "refused",
        recipients: 0,
        sender: "onboarding@resend.dev",
        provider_status: 403,
        error:
          "1 of 1 not accepted: HTTP 403 You can only send testing emails to your own email address ([email]).",
      },
    ]);
  },
);

Deno.test(
  "an accepted email leaves one working token: the earlier ones are retired after it",
  async () => {
    const result = await issue([ACCEPTED]);
    assertEquals(result.status, 200);
    assertEquals(
      [result.body["success"], result.body["from_test_address"]],
      [true, false],
    );
    const hash = String(result.created?.["token_hash"]);
    assertEquals(result.created?.["target_user_id"], TARGET.id);
    assertEquals(result.created?.["issued_by"], USER_ID);
    // The email carries the token whose hash was stored, to the target only.
    assertEquals(result.mails.length, 1);
    assertEquals(result.mails[0]?.["to"], [TARGET.email]);
    assertEquals(await sha256Hex(emailedToken(result.mails[0])), hash);
    // The tokens of that account that end before the new one end now. Never
    // the new one, nor one asked for after it (races.test.ts).
    assertEquals(result.burned, []);
    assertEquals(result.replaced.length, 1);
    const chosen = new URLSearchParams(result.replaced[0]);
    assertEquals(chosen.get("target_user_id"), `eq.${TARGET.id}`);
    assertEquals(
      chosen.getAll("expires_at").at(-1),
      `lt.${result.created?.["expires_at"]}`,
    );
    assertEquals(result.deliveries, [
      {
        alert_type: "admin_recovery",
        subject: "Your administrator recovery token",
        outcome: "sent",
        recipients: 1,
        sender: "support@myhealthcheckup.co.uk",
        provider_status: 200,
        error: null,
      },
    ]);
  },
);

Deno.test(
  "the token is in the email and nowhere else, and no record holds an address",
  async () => {
    const result = await issue([ACCEPTED]);
    const token = emailedToken(result.mails[0]);
    assert(token.length === 64, "the email carries a token");
    assertEquals(result.everything.includes(token), false);
    assertEquals(
      JSON.stringify(result.deliveries).includes(TARGET.email),
      false,
    );
    assertEquals(JSON.stringify(result.body).includes(TARGET.email), false);
  },
);

Deno.test(
  "an email that reaches the owner through the test address says so",
  async () => {
    const result = await issue([NOT_VERIFIED, ACCEPTED]);
    assertEquals(
      [result.status, result.body["from_test_address"]],
      [200, true],
    );
    assertEquals(result.deliveries[0]?.["sender"], "onboarding@resend.dev");
  },
);

Deno.test(
  "an email service that is down or missing its key issues no token",
  async () => {
    const down = await issue([
      { status: 500, body: { message: "Internal error" } },
    ]);
    assertEquals(down.status, 502);
    assertEquals(
      down.body["error"],
      "The recovery email was not sent, so no token was issued: the email service has a fault (HTTP 500).",
    );
    assertEquals(down.mails.length, 2, "tried once more");
    assertEquals(down.burned, [
      `?token_hash=eq.${down.created?.["token_hash"]}`,
    ]);
    assertEquals(down.deliveries[0]?.["outcome"], "failed");

    const noKey = await issue([ACCEPTED], null);
    assertEquals(noKey.status, 503);
    assertEquals(
      noKey.body["error"],
      "The recovery email was not sent, so no token was issued: RESEND_API_KEY is not set.",
    );
    assertEquals([noKey.created, noKey.mails.length], [undefined, 0]);
    assertEquals(noKey.deliveries[0]?.["outcome"], "failed");
  },
);
