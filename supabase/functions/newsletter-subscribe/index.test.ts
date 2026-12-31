// Newsletter sign-up with a confirmation step: what is stored, what is sent
// and what the person is told. Runs the deployed handler against a fake
// database and a fake Resend, so it needs no network.
import {
  assert,
  assertEquals,
  assertMatch,
  assertStringIncludes,
} from "jsr:@std/assert@1.0.19";
import { captureHandler } from "../_shared/testing/capture-handler.ts";
import {
  SERVICE_KEY,
  withFakeSupabase,
} from "../_shared/testing/admin-scenarios.ts";
import { hmacHex } from "../_shared/rate-limit.ts";

const handler = await captureHandler(() => import("./index.ts"));

const UNSUBSCRIBE_TOKEN = "7b0a4f6e-3c1d-4e2a-9f5b-0a1b2c3d4e5f";
const ADDRESS = "203.0.113.9";
const SENT = { status: 200, body: { id: "mail-id" } };
const NOT_VERIFIED = {
  status: 403,
  body: { message: "The myhealthcheckup.co.uk domain is not verified." },
};
const OWNER_ONLY = {
  status: 403,
  body: {
    message:
      "You can only send testing emails to your own email address (owner@example.com).",
  },
};

interface Scenario {
  resend?: Array<{ status: number; body: unknown }>;
  resendKey?: string | null;
  /** What each database function answers. */
  confirmed?: boolean;
  unsubscribed?: boolean;
  databaseDown?: boolean;
  /** The database refuses the sign-up: the mailbox has had its five today. */
  enteredToday?: boolean;
  /** The unused link this sign-up replaces. */
  replaced?: { hash: string; end: string };
  restoreFails?: boolean;
  /** Counters that answer "over the limit". */
  over?: string[];
  raw?: string;
}

interface Step {
  /** "limit <endpoint>", "call <function>", "email", "table <name>". */
  what: string;
  body: Record<string, unknown>;
}

async function post(body: unknown, scenario: Scenario = {}) {
  const steps: Step[] = [];
  const said: string[] = [];
  let answered: { status: number; body: Record<string, unknown> } | undefined;
  let mails = 0;
  await withFakeSupabase(
    {},
    async () => {
      const fake = globalThis.fetch;
      const consoles = [console.log, console.warn, console.error];
      console.log =
        console.warn =
        console.error =
          (...args: unknown[]) => {
            said.push(args.map(String).join(" "));
          };
      // Read the bodies before the shared fake answers.
      globalThis.fetch = async (input, init) => {
        const url = new URL(
          input instanceof Request ? input.url : String(input),
        );
        const sent = init?.body ? JSON.parse(String(init.body)) : {};
        const rpc = /\/rpc\/([a-z_]+)$/.exec(url.pathname)?.[1];
        if (url.hostname === "api.resend.com")
          steps.push({ what: "email", body: sent });
        else if (rpc === "rate_limit_hit")
          steps.push({ what: `limit ${sent.p_endpoint}`, body: sent });
        else if (rpc) steps.push({ what: `call ${rpc}`, body: sent });
        // The call log is written after the answer: not a step of the work.
        else if (
          url.pathname.includes("/rest/v1/") &&
          !url.pathname.endsWith("/edge_function_logs")
        )
          steps.push({
            what: `table ${url.pathname.split("/").pop()}`,
            body: sent,
          });
        return await fake(input, init);
      };
      try {
        const response = await handler(
          new Request("https://test.local/newsletter-subscribe", {
            method: "POST",
            headers: {
              "content-type": "application/json",
              "cf-connecting-ip": ADDRESS,
              "user-agent": "Browser/1",
            },
            body: scenario.raw ?? JSON.stringify(body),
          }),
        );
        answered = { status: response.status, body: await response.json() };
      } finally {
        globalThis.fetch = fake;
        [console.log, console.warn, console.error] = consoles;
      }
    },
    {
      RESEND_API_KEY:
        scenario.resendKey === undefined ? "key-for-tests" : scenario.resendKey,
    },
    (url) => {
      if (url.hostname === "api.resend.com") {
        const replies = scenario.resend ?? [SENT];
        const reply = replies[Math.min(mails++, replies.length - 1)]!;
        return Response.json(reply.body, { status: reply.status });
      }
      const rpc = /\/rpc\/([a-z_]+)$/.exec(url.pathname)?.[1];
      if (rpc === "rate_limit_hit")
        return Response.json(
          !scenario.over?.includes(String(steps.at(-1)?.body["p_endpoint"])),
        );
      if (rpc && scenario.databaseDown)
        return Response.json(
          { code: "XX000", message: "the database is down" },
          { status: 500 },
        );
      if (rpc === "newsletter_request_confirmation")
        return Response.json(
          scenario.enteredToday
            ? []
            : [
                {
                  unsubscribe: UNSUBSCRIBE_TOKEN,
                  replaced_hash: scenario.replaced?.hash ?? null,
                  replaced_end: scenario.replaced?.end ?? null,
                },
              ],
        );
      if (rpc === "newsletter_restore_confirmation")
        return scenario.restoreFails
          ? Response.json({ message: "down" }, { status: 500 })
          : Response.json(Boolean(scenario.replaced));
      if (rpc === "newsletter_confirm")
        return Response.json(scenario.confirmed ?? true);
      if (rpc === "newsletter_unsubscribe")
        return Response.json(scenario.unsubscribed ?? true);
      return null;
    },
  );
  return {
    ...answered!,
    steps,
    order: steps.map((step) => step.what),
    emails: steps.filter((step) => step.what === "email").map((s) => s.body),
    call: (name: string) =>
      steps.find((step) => step.what === `call ${name}`)?.body,
    said: said.join("\n"),
    everything: JSON.stringify([
      answered,
      steps.filter((s) => s.what !== "email"),
    ]),
  };
}

const sha256Hex = async (value: string): Promise<string> =>
  Array.from(
    new Uint8Array(
      await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)),
    ),
    (b) => b.toString(16).padStart(2, "0"),
  ).join("");

const signUp = {
  email: " Reader@Example.test ",
  source: "footer",
  consent: true,
};
const CONFIRM_TOKEN = "ab".repeat(32);

Deno.test(
  "a sign-up stores a pending token, sends one link and says to check the inbox",
  async () => {
    const result = await post(signUp);
    assertEquals(result.status, 200);
    assertEquals(result.body, {
      ok: true,
      message:
        "Check your inbox. We have sent a link to confirm your subscription.",
    });
    assertEquals(result.order, [
      "limit newsletter-subscribe",
      "limit newsletter-subscribe-recipient",
      "limit newsletter-subscribe-email-global",
      "call newsletter_request_confirmation",
      "email",
    ]);

    // The database gets the address, the token's hash and when it ends.
    const stored = result.call("newsletter_request_confirmation")!;
    assertEquals(
      [stored["p_email"], stored["p_source"]],
      ["reader@example.test", "footer"],
    );
    assertMatch(String(stored["p_token_hash"]), /^[0-9a-f]{64}$/);
    const days =
      (Date.parse(String(stored["p_expires_at"])) - Date.now()) / 86_400_000;
    assert(days > 6.99 && days <= 7, `the link lasts ${days} days`);

    // The email carries the token itself, to that address only.
    const [mail] = result.emails;
    assertEquals(
      [mail!["to"], mail!["reply_to"], mail!["from"], mail!["subject"]],
      [
        ["reader@example.test"],
        "support@myhealthcheckup.co.uk",
        "YourHealth Checkup <support@myhealthcheckup.co.uk>",
        "Confirm your subscription to YourHealth Checkup",
      ],
    );
    for (const part of [String(mail!["text"]), String(mail!["html"])]) {
      const token = /newsletter\/confirm#token=([0-9a-f]{64})/.exec(part)?.[1];
      assert(token, "the email carries a confirmation link");
      assertEquals(await sha256Hex(token), stored["p_token_hash"]);
      // Every email has a working unsubscribe link.
      assertStringIncludes(
        part,
        `https://myhealthcheckup.co.uk/newsletter/unsubscribe#token=${UNSUBSCRIBE_TOKEN}`,
      );
      // The token is in the email and nowhere else.
      assertEquals(result.everything.includes(token), false);
    }
  },
);

Deno.test(
  "a sign-up never reads the list, so its answer cannot say who is subscribed",
  async () => {
    // Whatever the address already is (new, pending, unsubscribed, active),
    // the handler makes the same one call and sends the same email. The
    // status is decided inside the database and never comes back.
    const result = await post(signUp);
    assertEquals(
      result.order.filter((what) => what.startsWith("table")),
      [],
    );
    assertEquals(
      result.order.filter((what) => what.startsWith("call")),
      ["call newsletter_request_confirmation"],
    );
    assertEquals(
      Object.keys(result.call("newsletter_request_confirmation")!).sort(),
      ["p_email", "p_expires_at", "p_source", "p_token_hash"],
    );
  },
);

Deno.test(
  "a source the database could not store never fails the sign-up",
  async () => {
    const stored = async (source: unknown) =>
      (await post({ ...signUp, source })).call(
        "newsletter_request_confirmation",
      )?.["p_source"];
    assertEquals(await stored("home hero"), "home hero");
    assertEquals(await stored(undefined), "footer");
    assertEquals(await stored(7), "footer");
    assertEquals(await stored("foot\u0000er"), "footer");
    assertEquals(await stored("s".repeat(80)), "s".repeat(64));
    // Cut in the middle of a character: the half is replaced, not stored.
    assertEquals(
      await stored(`${"s".repeat(63)}😀`),
      `${"s".repeat(63)}\ufffd`,
    );
  },
);

Deno.test(
  "an email the service refused is not called sent, and nobody is subscribed",
  async () => {
    // Today's state: the domain is not verified in Resend.
    const refused = await post(signUp, { resend: [NOT_VERIFIED, OWNER_ONLY] });
    assertEquals(refused.status, 502);
    assertEquals(refused.body, {
      error:
        "We could not send the confirmation email. Please try again later.",
    });
    // Both senders were tried, the real domain first.
    assertEquals(
      refused.emails.map((mail) => mail["from"]),
      [
        "YourHealth Checkup <support@myhealthcheckup.co.uk>",
        "YourHealth Checkup <onboarding@resend.dev>",
      ],
    );
    // Nothing made the address active: no confirmation was asked for.
    assertEquals(refused.call("newsletter_confirm"), undefined);

    // The day the domain is verified the first request is accepted.
    const verified = await post(signUp, { resend: [SENT] });
    assertEquals([verified.status, verified.emails.length], [200, 1]);
  },
);

Deno.test(
  "when no email can go, the form says so and stores nothing",
  async () => {
    for (const scenario of [
      { resendKey: null },
      { over: ["newsletter-subscribe-email-global"] },
    ] as Scenario[]) {
      const result = await post(signUp, scenario);
      assertEquals(result.status, 503);
      assertEquals(result.body, {
        error:
          "We cannot send confirmation emails at the moment. Please try again later.",
      });
      assertEquals(
        result.order.filter((what) => !what.startsWith("limit")),
        [],
      );
    }
  },
);

Deno.test(
  "one address gets five sign-ups an hour, and one mailbox is named three times",
  async () => {
    const within = await post(signUp);
    const [byAddress, byMailbox] = within.steps.map((step) => step.body);
    assertEquals(byAddress, {
      p_endpoint: "newsletter-subscribe",
      p_client_key: await hmacHex(SERVICE_KEY, ADDRESS),
      p_limit: 5,
      p_window_seconds: 3600,
    });
    assertEquals(byMailbox, {
      p_endpoint: "newsletter-subscribe-recipient",
      p_client_key: await hmacHex(
        SERVICE_KEY,
        "newsletter:reader@example.test",
      ),
      p_limit: 3,
      p_window_seconds: 3600,
    });

    const sixth = await post(signUp, { over: ["newsletter-subscribe"] });
    assertEquals(
      [sixth.status, sixth.body, sixth.order],
      [
        429,
        { error: "Too many requests. Please try again later." },
        ["limit newsletter-subscribe"],
      ],
    );
    const fourth = await post(signUp, {
      over: ["newsletter-subscribe-recipient"],
    });
    assertEquals(fourth.status, 429);
    assertEquals(fourth.body, {
      error:
        "This address has been entered several times in the last hour. Please check your inbox, or try again later.",
    });
    assertEquals(fourth.emails, []);
    assertEquals(fourth.call("newsletter_request_confirmation"), undefined);
  },
);

Deno.test(
  "the sixth sign-up naming one mailbox in a day sends nothing",
  async () => {
    const result = await post(signUp, { enteredToday: true });
    assertEquals(result.status, 429);
    assertEquals(result.body, {
      error:
        "This address has been entered several times today. Please check your inbox, or try again tomorrow.",
    });
    // The database was asked, said no, and no email went.
    assertEquals(result.order.at(-1), "call newsletter_request_confirmation");
    assertEquals(result.emails, []);
  },
);

Deno.test("the link in the email makes the address active, once", async () => {
  const confirmed = await post({ action: "confirm", token: CONFIRM_TOKEN });
  assertEquals(
    [confirmed.status, confirmed.body],
    [200, { ok: true, message: "You are subscribed." }],
  );
  assertEquals(confirmed.order, [
    "limit newsletter-confirm",
    "call newsletter_confirm",
  ]);
  // The database is asked by the token's hash, with where the consent came from.
  assertEquals(confirmed.call("newsletter_confirm"), {
    p_token_hash: await sha256Hex(CONFIRM_TOKEN),
    p_consent_ip: ADDRESS,
    p_consent_user_agent: "Browser/1",
  });
  assertEquals(confirmed.everything.includes(CONFIRM_TOKEN), false);

  // Used, run out or replaced by a newer link: the database says no.
  const spent = await post(
    { action: "confirm", token: CONFIRM_TOKEN },
    { confirmed: false },
  );
  assertEquals(
    [spent.status, spent.body],
    [
      410,
      {
        error:
          "This link has expired or has already been used. Only the newest link works.",
      },
    ],
  );
});

Deno.test("the unsubscribe link works by its token alone", async () => {
  const done = await post({ action: "unsubscribe", token: UNSUBSCRIBE_TOKEN });
  assertEquals(
    [done.status, done.body],
    [200, { ok: true, message: "You are unsubscribed." }],
  );
  assertEquals(done.call("newsletter_unsubscribe"), {
    p_token: UNSUBSCRIBE_TOKEN,
  });
  const unknown = await post(
    { action: "unsubscribe", token: UNSUBSCRIBE_TOKEN },
    { unsubscribed: false },
  );
  assertEquals(unknown.status, 404);
  assertStringIncludes(
    String(unknown.body["error"]),
    "support@myhealthcheckup.co.uk",
  );
});

Deno.test(
  "a request that cannot be acted on is refused before the database is asked",
  async () => {
    const refusals: Array<[unknown, number, string]> = [
      [{ consent: true }, 400, "Please enter a valid email address."],
      [{ email: 7, consent: true }, 400, "Please enter a valid email address."],
      [
        { email: null, consent: true },
        400,
        "Please enter a valid email address.",
      ],
      [
        { email: "nobody", consent: true },
        400,
        "Please enter a valid email address.",
      ],
      // A NUL, a control character and half a character are not an address.
      [
        { email: "rea\u0000der@example.test", consent: true },
        400,
        "Please enter a valid email address.",
      ],
      [
        { email: "rea\u0007der@example.test", consent: true },
        400,
        "Please enter a valid email address.",
      ],
      [
        { email: "rea\ud83dder@example.test", consent: true },
        400,
        "Please enter a valid email address.",
      ],
      [
        { email: `${"a".repeat(250)}@example.test`, consent: true },
        400,
        "Please enter a valid email address.",
      ],
      [
        { email: "reader@example.test" },
        400,
        "Consent is required to subscribe.",
      ],
      [
        { email: "reader@example.test", consent: "yes" },
        400,
        "Consent is required to subscribe.",
      ],
      // A field no person sees was filled in: nothing is claimed.
      [
        { ...signUp, hp: "Acme Ltd" },
        400,
        "We could not accept this form. Please email support@myhealthcheckup.co.uk.",
      ],
      [{ ...signUp, action: "delete" }, 400, "Unknown action."],
      [
        { action: "confirm", token: "short" },
        400,
        "This link is not complete. Open the link in our email again.",
      ],
      [
        { action: "confirm", token: UNSUBSCRIBE_TOKEN },
        400,
        "This link is not complete. Open the link in our email again.",
      ],
      [
        { action: "unsubscribe", token: CONFIRM_TOKEN },
        400,
        "This link is not complete. Open the link in our email again.",
      ],
      [
        { action: "unsubscribe" },
        400,
        "This link is not complete. Open the link in our email again.",
      ],
      ["text", 400, "Please enter a valid email address."],
    ];
    for (const [body, status, sentence] of refusals) {
      const result = await post(body);
      assertEquals(
        [result.status, result.body],
        [status, { error: sentence }],
        sentence,
      );
      assertEquals(result.order, [], sentence);
    }
    const broken = await post(null, { raw: "{not json" });
    assertEquals(
      [broken.status, broken.body, broken.order],
      [400, { error: "Request body must be valid JSON." }, []],
    );
  },
);

Deno.test(
  "a database that is down is an error, not a subscription",
  async () => {
    const signedUp = await post(signUp, { databaseDown: true });
    assertEquals(
      [signedUp.status, signedUp.body, signedUp.emails],
      [500, { error: "Subscription failed. Please try again." }, []],
    );
    const confirmed = await post(
      { action: "confirm", token: CONFIRM_TOKEN },
      { databaseDown: true },
    );
    assertEquals(
      [confirmed.status, confirmed.body],
      [500, { error: "Subscription failed. Please try again." }],
    );
    const unsubscribed = await post(
      { action: "unsubscribe", token: UNSUBSCRIBE_TOKEN },
      { databaseDown: true },
    );
    assertEquals(unsubscribed.status, 500);
    assertStringIncludes(
      String(unsubscribed.body["error"]),
      "We could not unsubscribe you.",
    );
  },
);

Deno.test(
  "no address, email or token reaches a log line, whatever fails",
  async () => {
    const runs: Array<[unknown, Scenario]> = [
      [signUp, {}],
      [signUp, { resend: [NOT_VERIFIED, OWNER_ONLY] }],
      [signUp, { databaseDown: true }],
      [signUp, { resendKey: null }],
      [signUp, { enteredToday: true }],
      [{ action: "confirm", token: CONFIRM_TOKEN }, { confirmed: false }],
      [{ action: "confirm", token: CONFIRM_TOKEN }, { databaseDown: true }],
      [
        { action: "unsubscribe", token: UNSUBSCRIBE_TOKEN },
        { databaseDown: true },
      ],
    ];
    for (const [body, scenario] of runs) {
      const result = await post(body, scenario);
      for (const secret of [
        "reader@example.test",
        "Reader@Example.test",
        ADDRESS,
        CONFIRM_TOKEN,
        UNSUBSCRIBE_TOKEN,
        "owner@example.com",
      ])
        assertEquals(result.said.includes(secret), false, secret);
    }
  },
);

Deno.test(
  "a refused email puts the replaced link back, an accepted one does not",
  async () => {
    const replaced = { hash: "cd".repeat(32), end: "2027-01-05T10:00:00Z" };
    const refused = await post(signUp, {
      replaced,
      resend: [NOT_VERIFIED, OWNER_ONLY],
    });
    assertEquals(refused.order.slice(-4), [
      "call newsletter_request_confirmation",
      "email",
      "email",
      "call newsletter_restore_confirmation",
    ]);
    assertEquals(refused.call("newsletter_restore_confirmation"), {
      p_token_hash: refused.call("newsletter_request_confirmation")![
        "p_token_hash"
      ],
      p_replaced_hash: replaced.hash,
      p_replaced_end: replaced.end,
    });
    const accepted = await post(signUp, { replaced });
    assertEquals(accepted.status, 200);
    assertEquals(accepted.call("newsletter_restore_confirmation"), undefined);
  },
);

Deno.test(
  "a refused email does the same steps and answers the same whatever came before",
  async () => {
    const resend = [NOT_VERIFIED, OWNER_ONLY];
    const replaced = { hash: "cd".repeat(32), end: "2027-01-05T10:00:00Z" };
    const first = await post(signUp, { resend });
    for (const scenario of [{ replaced }, { restoreFails: true }]) {
      const other = await post(signUp, { resend, ...scenario });
      assertEquals(
        [other.status, other.body, other.order],
        [first.status, first.body, first.order],
      );
    }
    assertEquals(first.status, 502);
  },
);
