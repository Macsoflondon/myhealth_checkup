// The deployed handler end to end, against a fake database and a fake Resend:
// what it answers and what it writes to alert_deliveries for each outcome.
import { assertEquals } from "jsr:@std/assert@1.0.19";
import { captureHandler } from "../_shared/testing/capture-handler.ts";
import {
  SERVICE_KEY,
  userToken,
  withFakeSupabase,
} from "../_shared/testing/admin-scenarios.ts";

const handler = await captureHandler(() => import("./index.ts"));
const OWNER = {
  id: "de25b525-3e2f-4fa3-bb7f-06541a7661c3",
  email: "owner@example.test",
  enabled: true,
  alert_types: ["cron_failure", "soc_incident_opened"],
};

interface Scenario {
  recipients?: unknown[];
  lookupFails?: boolean;
  resend?: Array<{ status: number; body: unknown }>;
  resendKey?: string | null;
  token?: string;
}

async function call(payload: unknown, scenario: Scenario = {}) {
  const rows: Array<Record<string, unknown>> = [];
  const statuses: Array<Record<string, unknown>> = [];
  let mails = 0;
  const replies = scenario.resend ?? [{ status: 200, body: { id: "mail" } }];
  let answered: { status: number; body: Record<string, unknown> } | undefined;
  await withFakeSupabase(
    {},
    async () => {
      // Read insert bodies before the shared fake answers.
      const fake = globalThis.fetch;
      globalThis.fetch = async (input, init) => {
        const url = input instanceof Request ? input.url : String(input);
        if (url.includes("/alert_deliveries"))
          rows.push(JSON.parse(String(init?.body)));
        if (url.includes("/edge_function_logs"))
          statuses.push(JSON.parse(String(init?.body)));
        return await fake(input, init);
      };
      try {
        const response = await handler(
          new Request("https://test.local/security-alert-notify", {
            method: "POST",
            headers: {
              "user-agent": "pg_net/0.20.3",
              Authorization: `Bearer ${scenario.token ?? SERVICE_KEY}`,
            },
            body: JSON.stringify(payload),
          }),
        );
        answered = { status: response.status, body: await response.json() };
        await new Promise((resolve) => setTimeout(resolve, 0));
      } finally {
        globalThis.fetch = fake;
      }
    },
    {
      RESEND_API_KEY:
        scenario.resendKey === undefined ? "key" : scenario.resendKey,
    },
    (url) => {
      if (url.pathname.endsWith("/security_alert_recipients"))
        return scenario.lookupFails
          ? Response.json({ message: "down", code: "XX000" }, { status: 500 })
          : Response.json(scenario.recipients ?? [OWNER]);
      if (url.pathname.endsWith("/alert_deliveries"))
        return new Response(null, { status: 201 });
      if (url.hostname === "api.resend.com") {
        const reply = replies[Math.min(mails++, replies.length - 1)]!;
        return Response.json(reply.body, { status: reply.status });
      }
      if (url.pathname.endsWith("/auth/v1/admin/users"))
        return Response.json({ message: "no" }, { status: 401 });
      return null;
    },
  );
  return { ...answered!, rows, logged: statuses.at(-1), mails };
}

const incident = {
  alert_type: "soc_incident_opened",
  subject: "[MHC] Anomaly",
  lines: ["Source: edge-function"],
};

Deno.test(
  "an alert nobody receives is a failure, in the answer, the log and the record",
  async () => {
    // The case of 23/12/2026: an incident, and an owner listed for other types only.
    const result = await call(incident, { recipients: [] });
    assertEquals(result.status, 424);
    assertEquals(result.body, {
      sent: 0,
      reason: "no_recipient",
      error: "No one is set to receive soc_incident_opened alerts.",
    });
    assertEquals(
      [result.logged?.["status"], result.logged?.["http_status"]],
      ["error", 424],
    );
    assertEquals(result.rows, [
      {
        alert_type: "soc_incident_opened",
        subject: "[MHC] Anomaly",
        recipients: 0,
        sender: null,
        provider_status: null,
        outcome: "no_recipient",
        error: "No one is set to receive soc_incident_opened alerts.",
      },
    ]);
    assertEquals(result.mails, 0);
  },
);

Deno.test(
  "an accepted alert is recorded as sent, never with an address",
  async () => {
    const result = await call(incident);
    assertEquals(
      [result.status, result.body],
      [200, { sent: 1, from_test_address: false }],
    );
    assertEquals(result.logged?.["status"], "success");
    assertEquals(
      [result.rows[0]?.["outcome"], result.rows[0]?.["recipients"]],
      ["sent", 1],
    );
    assertEquals(
      JSON.stringify(result.rows).includes("owner@example.test"),
      false,
    );
  },
);

Deno.test("a refusal by Resend is an error with its reason", async () => {
  const result = await call(incident, {
    resend: [
      { status: 403, body: { message: "The domain is not verified" } },
      {
        status: 403,
        body: {
          message:
            "You can only send testing emails to your own email address (x@example.com)",
        },
      },
    ],
  });
  assertEquals(result.status, 502);
  assertEquals(
    [result.rows[0]?.["outcome"], result.rows[0]?.["provider_status"]],
    ["refused", 403],
  );
  assertEquals(
    String(result.rows[0]?.["error"]).includes("x@example.com"),
    false,
  );
  assertEquals(result.logged?.["status"], "error");
});

Deno.test(
  "a missing key and an unreadable list are recorded as failed",
  async () => {
    const noKey = await call(incident, { resendKey: null });
    assertEquals([noKey.status, noKey.rows[0]?.["outcome"]], [500, "failed"]);
    const noList = await call(incident, { lookupFails: true });
    assertEquals([noList.status, noList.rows[0]?.["outcome"]], [500, "failed"]);
  },
);

Deno.test("only the service role may send", async () => {
  for (const token of [userToken("aal2"), "nonsense", ""]) {
    const result = await call(incident, { token });
    assertEquals([result.status, result.rows, result.mails], [401, [], 0]);
  }
});
