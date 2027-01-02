// What becomes of a complaint, and what the person is told, when the
// database or the email service says no. Runs the deployed handler against a
// fake database and a fake Resend, so it needs no network.
import {
  assert,
  assertEquals,
  assertMatch,
  assertStringIncludes,
} from "jsr:@std/assert@1.0.19";
import { captureHandler } from "../_shared/testing/capture-handler.ts";
import { withFakeSupabase } from "../_shared/testing/admin-scenarios.ts";
import { DATA_REQUEST_LIMIT, REPLY_TIME } from "../_shared/reply-time.ts";

const handler = await captureHandler(() => import("./index.ts"));

const complaint = {
  name: "A Consumer",
  email: "Consumer@Example.test",
  category: "complaint",
  providerName: "Medichecks",
  orderRef: "ORD-77",
  message: "My thyroid results came a week late and nobody answered.",
  consent: true,
};

const SENT = { status: 200, body: { id: "mail-id" } };
const NOT_VERIFIED = {
  status: 403,
  body: {
    name: "validation_error",
    message: "The myhealthcheckup.co.uk domain is not verified.",
  },
};
const OWNER_ONLY = {
  status: 403,
  body: {
    message:
      "You can only send testing emails to your own email address (owner@example.com).",
  },
};

interface Scenario {
  /** What Resend answers to an email for this address: the last one repeats. */
  toPerson?: Array<{ status: number; body: unknown }>;
  toSupport?: Array<{ status: number; body: unknown }>;
  resendKey?: string | null;
  /** The insert fails outright, or its first reference is already taken. */
  storeFails?: boolean;
  referenceTaken?: boolean;
  /** Counters that answer "over the limit". */
  over?: string[];
  raw?: string;
}

interface Step {
  /** "store", "stamp notified_at", "email support", "limit submit-complaint" … */
  what: string;
  body: Record<string, unknown>;
}

async function submit(body: unknown = complaint, scenario: Scenario = {}) {
  const steps: Step[] = [];
  const said: string[] = [];
  let answered: { status: number; body: Record<string, unknown> } | undefined;
  let stores = 0;
  const sentTo = { person: 0, support: 0 };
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
        if (url.hostname === "api.resend.com")
          steps.push({
            what:
              sent.to[0] === "support@myhealthcheckup.co.uk"
                ? "email support"
                : "email person",
            body: sent,
          });
        else if (url.pathname.endsWith("/consumer_complaints"))
          steps.push({
            what:
              init?.method === "POST"
                ? "store"
                : `stamp ${Object.keys(sent).join(",")}`,
            body: { ...sent, filter: decodeURIComponent(url.search) },
          });
        else if (url.pathname.endsWith("/rpc/rate_limit_hit"))
          steps.push({ what: `limit ${sent.p_endpoint}`, body: sent });
        return await fake(input, init);
      };
      try {
        const response = await handler(
          new Request("https://test.local/submit-complaint", {
            method: "POST",
            headers: {
              "content-type": "application/json",
              "cf-connecting-ip": "203.0.113.9",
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
    (url, method) => {
      if (url.hostname === "api.resend.com") {
        const last = steps.at(-1)!;
        const [replies, key] =
          last.what === "email support"
            ? ([scenario.toSupport ?? [SENT], "support"] as const)
            : ([scenario.toPerson ?? [SENT], "person"] as const);
        const reply = replies[Math.min(sentTo[key]++, replies.length - 1)]!;
        return Response.json(reply.body, { status: reply.status });
      }
      if (url.pathname.endsWith("/rpc/rate_limit_hit"))
        return Response.json(
          !scenario.over?.includes(String(steps.at(-1)?.body["p_endpoint"])),
        );
      if (url.pathname.endsWith("/consumer_complaints")) {
        if (method !== "POST") return new Response(null, { status: 204 });
        stores++;
        if (scenario.storeFails)
          return Response.json(
            { code: "XX000", message: "the database is down" },
            { status: 500 },
          );
        if (scenario.referenceTaken && stores === 1)
          return Response.json(
            { code: "23505", message: "duplicate key value" },
            { status: 409 },
          );
        return new Response(null, { status: 201 });
      }
      return null;
    },
  );
  return {
    ...answered!,
    steps,
    order: steps.map((step) => step.what),
    stored: steps.filter((step) => step.what === "store").at(-1)?.body,
    emails: steps.filter((step) => step.what.startsWith("email")),
    said: said.join("\n"),
  };
}

Deno.test(
  "a complaint is stored before any email, and each accepted email stamps it",
  async () => {
    const before = Date.now();
    const result = await submit();
    assertEquals(result.status, 200);
    const reference = String(result.body["reference"]);
    assertMatch(reference, /^MHC-[0-9A-Z]+-[0-9A-Z]{4}$/);
    assertEquals(result.body, { ok: true, reference, acknowledged: true });
    assertEquals(result.order, [
      "limit submit-complaint",
      "store",
      "limit submit-complaint-email-global",
      "email person",
      "stamp acknowledged_at",
      "limit submit-complaint-notify-email-global",
      "email support",
      "stamp notified_at",
    ]);
    // Both emails count against one hourly budget each, shared by every caller.
    assertEquals(
      result.steps
        .filter((step) => step.what.endsWith("-email-global"))
        .map((step) => [
          step.body["p_client_key"],
          step.body["p_limit"],
          step.body["p_window_seconds"],
        ]),
      [
        ["all-callers", 30, 3600],
        ["all-callers", 30, 3600],
      ],
    );

    // The row holds what was sent, the reference, and when consent was given.
    const { consent_given_at, filter: _, ...row } = result.stored!;
    assertEquals(row, {
      reference,
      category: "complaint",
      name: "A Consumer",
      email: "consumer@example.test",
      provider_name: "Medichecks",
      order_ref: "ORD-77",
      message: complaint.message,
    });
    const consented = Date.parse(String(consent_given_at));
    assert(consented >= before && consented <= Date.now());
    // Each stamp is for this complaint alone.
    for (const step of result.steps.filter((s) => s.what.startsWith("stamp")))
      assertEquals(step.body["filter"], `?reference=eq.${reference}`);

    // The person gets their reference, and a reply reaches support.
    const [toPerson, toSupport] = result.emails.map((step) => step.body);
    assertEquals(
      [toPerson!["to"], toPerson!["reply_to"], toPerson!["subject"]],
      [
        ["consumer@example.test"],
        "support@myhealthcheckup.co.uk",
        `We have your message (reference ${reference})`,
      ],
    );
    assertStringIncludes(String(toPerson!["text"]), reference);
    // The message goes to the support mailbox only, and a reply reaches the person.
    assertEquals(
      [toSupport!["to"], toSupport!["reply_to"]],
      [["support@myhealthcheckup.co.uk"], "consumer@example.test"],
    );
    assertStringIncludes(String(toSupport!["html"]), complaint.message);
    assertStringIncludes(
      String(toSupport!["html"]),
      "The person was emailed their reference.",
    );
    assertEquals(JSON.stringify(toPerson).includes(complaint.message), false);
  },
);

Deno.test(
  "a complaint whose emails are refused is still received, and the answer says what was sent",
  async () => {
    // Today's state: the domain is not verified in Resend.
    const refused = [NOT_VERIFIED, OWNER_ONLY];
    const result = await submit(complaint, {
      toPerson: refused,
      toSupport: refused,
    });
    assertEquals(result.status, 200);
    assertEquals(result.body, {
      ok: true,
      reference: result.stored!["reference"],
      acknowledged: false,
    });
    // Stored, both emails tried from both senders, and nothing stamped: the
    // health check and the admin list see a complaint no email carried.
    assertEquals(
      result.order.filter((what) => !what.startsWith("limit")),
      [
        "store",
        "email person",
        "email person",
        "email support",
        "email support",
      ],
    );
    assertStringIncludes(
      String(result.emails.at(-1)!.body["html"]),
      "The person was NOT emailed an acknowledgement. Acknowledge by hand.",
    );
  },
);

Deno.test(
  "a complaint that could not be stored is never reported as received",
  async () => {
    const result = await submit(complaint, { storeFails: true });
    assertEquals(result.status, 500);
    assertEquals(result.body, {
      error:
        "We could not send your message, so we have not received it. Please email support@myhealthcheckup.co.uk.",
    });
    // No email claims a complaint that does not exist.
    assertEquals(result.emails, []);
  },
);

Deno.test("each email is judged on its own", async () => {
  const noAck = await submit(complaint, {
    toPerson: [NOT_VERIFIED, OWNER_ONLY],
  });
  assertEquals([noAck.status, noAck.body["acknowledged"]], [200, false]);
  assertEquals(
    noAck.order.filter((what) => what.startsWith("stamp")),
    ["stamp notified_at"],
  );

  const noNotice = await submit(complaint, {
    toSupport: [{ status: 500, body: { message: "down" } }],
  });
  assertEquals([noNotice.status, noNotice.body["acknowledged"]], [200, true]);
  assertEquals(
    noNotice.order.filter((what) => what.startsWith("stamp")),
    ["stamp acknowledged_at"],
  );
});

Deno.test(
  "without an email key the complaint is stored and nothing is sent",
  async () => {
    const result = await submit(complaint, { resendKey: null });
    assertEquals(result.status, 200);
    assertEquals(result.body["acknowledged"], false);
    assertEquals(typeof result.body["reference"], "string");
    assertEquals(
      result.order.filter((what) => !what.startsWith("limit")),
      ["store"],
    );
  },
);

Deno.test("a reference that is taken is replaced once", async () => {
  const result = await submit(complaint, { referenceTaken: true });
  assertEquals(result.status, 200);
  assertEquals(result.order.filter((what) => what === "store").length, 2);
  assertEquals(result.body["reference"], result.stored!["reference"]);
});

Deno.test(
  "over the acknowledgement budget the complaint is stored and support is told to acknowledge",
  async () => {
    const result = await submit(complaint, {
      over: ["submit-complaint-email-global"],
    });
    assertEquals([result.status, result.body["acknowledged"]], [200, false]);
    assertEquals(
      result.order.filter((what) => !what.startsWith("limit")),
      ["store", "email support", "stamp notified_at"],
    );
    assertStringIncludes(
      String(result.emails[0]!.body["html"]),
      "The person was NOT emailed an acknowledgement.",
    );
  },
);

Deno.test(
  "over the shared budget for emails to support the complaint is stored, not emailed",
  async () => {
    // A flood from many addresses: each within its own limit.
    const result = await submit(complaint, {
      over: ["submit-complaint-notify-email-global"],
    });
    assertEquals(result.status, 200);
    assertEquals(result.body, {
      ok: true,
      reference: result.stored!["reference"],
      acknowledged: true,
    });
    // Stored and acknowledged. No email to support, so notified_at stays
    // empty and the complaint shows in Crux Control and the health check.
    assertEquals(
      result.order.filter((what) => !what.startsWith("limit")),
      ["store", "email person", "stamp acknowledged_at"],
    );
  },
);

Deno.test("the sixth complaint in an hour from one address waits", async () => {
  const result = await submit(complaint, { over: ["submit-complaint"] });
  assertEquals(result.status, 429);
  assertStringIncludes(
    String(result.body["error"]),
    "support@myhealthcheckup.co.uk",
  );
  assertEquals(result.order, ["limit submit-complaint"]);
  // The counter holds a keyed hash, never the address.
  const key = String(result.steps[0]!.body["p_client_key"]);
  assertMatch(key, /^[0-9a-f]{64}$/);
});

Deno.test(
  "a form that cannot be accepted is refused before anything is stored or sent",
  async () => {
    const refusals: Array<[unknown, string]> = [
      [{ ...complaint, name: "" }, "Please enter your name."],
      [{ ...complaint, name: 7 }, "Please enter your name."],
      [{ ...complaint, email: null }, "Please enter a valid email address."],
      [
        { ...complaint, email: "nobody" },
        "Please enter a valid email address.",
      ],
      // More than one address, or a name around one, is not an address.
      ...[
        "a@example.test,b@example.test",
        "a@example.test, b@example.test",
        "someone <a@example.test>",
        "a@example.test>,<b",
        '"a b"@example.test',
        "a@b@example.test",
        "a@example",
        "a@example.",
        "@example.test",
        // Cut at the limit this would be another person's address.
        `${"a".repeat(245)}@example.community`,
      ].map((email): [unknown, string] => [
        { ...complaint, email },
        "Please enter a valid email address.",
      ]),
      [{ ...complaint, category: "spam" }, "Please choose a valid category."],
      [
        { ...complaint, message: ["an", "array"] },
        "Please provide at least 20 characters describing the issue.",
      ],
      // Ten faces are twenty code units but ten characters.
      [
        { ...complaint, message: "😀".repeat(10) },
        "Please provide at least 20 characters describing the issue.",
      ],
      // A message is stored whole or not at all.
      [
        { ...complaint, message: "m".repeat(5001) },
        "Please keep your message to 5,000 characters or fewer.",
      ],
      [
        { ...complaint, consent: "yes" },
        "You must consent to us processing your data to respond.",
      ],
      // A field no person sees was filled in.
      [
        { ...complaint, hp: "Acme Ltd" },
        "We could not accept this form. Please email support@myhealthcheckup.co.uk.",
      ],
      ["text", "Please enter your name."],
      [null, "Please enter your name."],
    ];
    for (const [body, sentence] of refusals) {
      const result = await submit(body);
      assertEquals([result.status, result.body], [400, { error: sentence }]);
      assertEquals(result.order, [], sentence);
    }
    const broken = await submit(null, { raw: "{not json" });
    assertEquals(
      [broken.status, broken.body, broken.order],
      [400, { error: "Request body must be valid JSON." }, []],
    );
  },
);

Deno.test(
  "odd text is stored whole or cut at the limit, never broken",
  async () => {
    const result = await submit({
      ...complaint,
      // Line breaks and a tab in a field that is one line.
      name: `  Zoë — O'Neil\r\nBcc: x@example.test\t| ${"n".repeat(200)}`,
      providerName: "p".repeat(161),
      orderRef: "o".repeat(65),
      // A NUL, half an emoji, a whole one, and a line break that stays.
      message: `Twenty characters, a nul \u0000 and \ud83d half a face 😀\nSecond line.`,
    });
    assertEquals(result.status, 200);
    const row = result.stored!;
    assertEquals([...String(row["name"])].length, 120);
    assert(
      String(row["name"]).startsWith("Zoë — O'Neil Bcc: x@example.test | n"),
    );
    assertEquals(
      [String(row["provider_name"]).length, String(row["order_ref"]).length],
      [160, 64],
    );
    assertEquals(
      row["message"],
      "Twenty characters, a nul  and \ufffd half a face 😀\nSecond line.",
    );
    // The name is escaped in the email to support, and its subject is one line.
    const toSupport = result.emails.at(-1)!.body;
    assertStringIncludes(String(toSupport["html"]), "Zoë — O&#39;Neil Bcc");
    assertEquals(/[\r\n\t]/.test(String(toSupport["subject"])), false);
    // A message of exactly the limit is stored whole.
    const longest = await submit({ ...complaint, message: "m".repeat(5000) });
    assertEquals(
      [longest.status, String(longest.stored!["message"]).length],
      [200, 5000],
    );
    // A long address that is within the limit is not cut either.
    const address = `${"a".repeat(240)}@example.test`;
    const long = await submit({ ...complaint, email: address });
    assertEquals([long.status, long.stored!["email"]], [200, address]);
  },
);

Deno.test(
  "a reply address the email service will not take does not cost the mailbox its copy",
  async () => {
    const invalid = {
      status: 422,
      body: { name: "validation_error", message: "Invalid `reply_to` field." },
    };
    const result = await submit(complaint, { toSupport: [invalid, SENT] });
    assertEquals(result.status, 200);
    const [first, second] = result.emails
      .filter((step) => step.what === "email support")
      .map((step) => step.body);
    assertEquals(first!["reply_to"], "consumer@example.test");
    assertEquals("reply_to" in second!, false);
    // The same email otherwise, and it carries the address in its text.
    assertEquals(
      [second!["subject"], second!["html"]],
      [first!["subject"], first!["html"]],
    );
    assertStringIncludes(String(second!["html"]), "consumer@example.test");
    assertEquals(result.order.at(-1), "stamp notified_at");

    // Refused again: nothing is stamped, and nothing is tried a third time.
    const twice = await submit(complaint, { toSupport: [invalid] });
    assertEquals(
      twice.order.filter((what) => what === "email support").length,
      2,
    );
    assertEquals(twice.order.includes("stamp notified_at"), false);
    assertEquals([twice.status, twice.body["acknowledged"]], [200, true]);
  },
);

Deno.test(
  "what the person typed never reaches a log line, whatever fails",
  async () => {
    const refused = [NOT_VERIFIED, OWNER_ONLY];
    for (const scenario of [
      {},
      { toPerson: refused, toSupport: refused },
      { storeFails: true },
      { resendKey: null },
      { over: ["submit-complaint-email-global"] },
      { over: ["submit-complaint-notify-email-global"] },
    ] as Scenario[]) {
      const result = await submit(complaint, scenario);
      for (const typed of [
        "A Consumer",
        "consumer@example.test",
        "Consumer@Example.test",
        "thyroid",
        "Medichecks",
        "ORD-77",
        "203.0.113.9",
      ])
        assertEquals(result.said.includes(typed), false, typed);
    }
  },
);

Deno.test(
  "both emails give our one reply time and the legal limit",
  async () => {
    const result = await submit(complaint);
    assertEquals(REPLY_TIME, "within 14 working days");
    assertEquals(
      result.order.filter((what) => what.startsWith("email")),
      ["email person", "email support"],
    );
    // What each email says, in its HTML and in its plain text where it has one.
    const said = result.emails.flatMap((email) =>
      [email.body["html"], email.body["text"]]
        .filter((part): part is string => typeof part === "string")
        .map((part) => part.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ")),
    );
    assertEquals(said.length, 3);
    for (const text of said) {
      assertStringIncludes(text, REPLY_TIME);
      assertStringIncludes(text, DATA_REQUEST_LIMIT);
      assertEquals(
        text.match(/\d+ (?:working|business|calendar) (?:days?|hours?)/g),
        ["14 working days"],
      );
    }
  },
);
