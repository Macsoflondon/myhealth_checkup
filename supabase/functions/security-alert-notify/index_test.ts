// Tests for the alert rules in alerts.ts, the same module index.ts runs:
// which types are sent, who receives them and what the email contains.
// The function itself accepts only the service role, so nothing here calls it.

import {
  assert,
  assertEquals,
  assertStringIncludes,
} from "https://deno.land/std@0.224.0/assert/mod.ts";
import { claimedRole, isServiceRoleCaller } from "./auth.ts";
import {
  ALERT_ROUTING_URL,
  INTRO,
  isAlertType,
  payloadProblem,
  type RecipientRow,
  recipientsFor,
  renderHtml,
  ROUTED_ALERT_TYPES,
} from "./alerts.ts";

const ID_A = "de25b525-3e2f-4fa3-bb7f-06541a7661c3";
const ID_B = "11111111-1111-4111-8111-111111111111";
const rows: RecipientRow[] = [
  {
    id: ID_A,
    email: "a@example.test",
    enabled: true,
    alert_types: ["system_down", "soc_incident_opened"],
  },
  {
    id: ID_B,
    email: "b@example.test",
    enabled: true,
    alert_types: ["cron_failure", "critical"],
  },
  {
    id: "22222222-2222-4222-8222-222222222222",
    email: "off@example.test",
    enabled: false,
    alert_types: [...ROUTED_ALERT_TYPES],
  },
];

Deno.test("exactly six alert types are routed, each with intro text", () => {
  assertEquals(
    [...ROUTED_ALERT_TYPES],
    [
      "cron_failure",
      "rls_failure",
      "backup_restore_failure",
      "system_down",
      "system_recovered",
      "soc_incident_opened",
    ],
  );
  for (const type of [...ROUTED_ALERT_TYPES, "test_alert"] as const) {
    assert(isAlertType(type));
    assert(INTRO[type].length > 20, type);
  }
  for (const type of [
    "critical",
    "high",
    "scraper_alert",
    "csp_violation",
    "all",
    "",
    null,
  ])
    assertEquals(isAlertType(type), false);
});

Deno.test(
  "payloads with a missing or unknown type, or a test with no recipient, are refused",
  () => {
    assertEquals(
      payloadProblem({ subject: "missing type" }),
      "alert_type and subject required",
    );
    assertEquals(
      payloadProblem({ alert_type: "cron_failure" }),
      "alert_type and subject required",
    );
    assertEquals(payloadProblem(null), "alert_type and subject required");
    assertEquals(
      payloadProblem({ alert_type: "critical", subject: "s" }),
      "alert_type is not one this function sends",
    );
    assertEquals(
      payloadProblem({ alert_type: "test_alert", subject: "s" }),
      "test_alert needs the recipient_id of one recipient",
    );
    assertEquals(
      payloadProblem({
        alert_type: "test_alert",
        subject: "s",
        recipient_id: "not-an-id",
      }),
      "test_alert needs the recipient_id of one recipient",
    );
    assertEquals(
      payloadProblem({
        alert_type: "test_alert",
        subject: "s",
        recipient_id: ID_A,
      }),
      null,
    );
    assertEquals(
      payloadProblem({
        alert_type: "soc_incident_opened",
        subject: "s",
        lines: ["Source: cron"],
      }),
      null,
    );
  },
);

Deno.test(
  "an incident with nothing to say is refused, not quietly skipped",
  () => {
    const problem = "soc_incident_opened needs at least one line";
    assertEquals(
      payloadProblem({ alert_type: "soc_incident_opened", subject: "s" }),
      problem,
    );
    assertEquals(
      payloadProblem({
        alert_type: "soc_incident_opened",
        subject: "s",
        lines: ["  "],
      }),
      problem,
    );
    assertEquals(
      payloadProblem({ alert_type: "cron_failure", subject: "s" }),
      null,
    );
  },
);

Deno.test("a routed alert goes to enabled recipients holding its type", () => {
  assertEquals(recipientsFor({ alert_type: "soc_incident_opened" }, rows), [
    "a@example.test",
  ]);
  assertEquals(recipientsFor({ alert_type: "cron_failure" }, rows), [
    "b@example.test",
  ]);
  assertEquals(recipientsFor({ alert_type: "rls_failure" }, rows), []);
});

Deno.test("a test alert goes only to the one chosen, enabled recipient", () => {
  assertEquals(
    recipientsFor({ alert_type: "test_alert", recipient_id: ID_B }, rows),
    ["b@example.test"],
  );
  // Never routed by alert_types, never to a disabled or unknown recipient.
  assertEquals(
    recipientsFor(
      {
        alert_type: "test_alert",
        recipient_id: "22222222-2222-4222-8222-222222222222",
      },
      rows,
    ),
    [],
  );
  assertEquals(
    recipientsFor(
      {
        alert_type: "test_alert",
        recipient_id: "33333333-3333-4333-8333-333333333333",
      },
      rows,
    ),
    [],
  );
  assertEquals(recipientsFor({ alert_type: "test_alert" }, rows), []);
});

Deno.test(
  "a cron failure email carries the evidence path and the escaped error",
  () => {
    const html = renderHtml({
      alert_type: "cron_failure",
      subject: "[MHC TEST] Cron failure: cleanup_csp_reports",
      job_name: "cleanup_csp_reports",
      duration_ms: 412,
      error_message:
        'ERROR: relation "public.csp_reports" does not exist <b>(SQLSTATE 42P01)</b>',
      evidence_path: "evidence/cron/2026-Q2/",
      log_row_id: "11111111-1111-1111-1111-111111111111",
    });
    for (const text of [
      "cron_failure",
      "cleanup_csp_reports",
      "evidence/cron/2026-Q2/",
      "42P01",
      "412",
      "11111111-1111-1111-1111-111111111111",
      "&lt;b&gt;",
      "&quot;public.csp_reports&quot;",
    ])
      assertStringIncludes(html, text);
    assertEquals(html.includes("<b>"), false);
  },
);

Deno.test(
  "an incident email lists its lines and an RLS failure its details",
  () => {
    const incident = renderHtml({
      alert_type: "soc_incident_opened",
      subject: "[MHC] Cron failure · mhc-edge",
      lines: [
        "Source: cron",
        "Entity: mhc-edge",
        "Signal count: 3",
        "SOC watch: https://myhealthcheckup.co.uk/control/soc-watch",
      ],
    });
    for (const text of [
      "[MHC] Cron failure · mhc-edge",
      "Source: cron",
      "Signal count: 3",
      "/control/soc-watch",
      INTRO.soc_incident_opened,
      ALERT_ROUTING_URL,
    ])
      assertStringIncludes(incident, text);
    const rls = renderHtml({
      alert_type: "rls_failure",
      subject: "[MHC TEST] Backup restore 2026-Q2: FAIL",
      details: {
        rls: {
          tables_without_rls: 1,
          failing_tables: "user_profiles,test_results",
        },
      },
    });
    for (const text of ["tables_without_rls", "user_profiles", "test_results"])
      assertStringIncludes(rls, text);
  },
);

const jwt = (payload: Record<string, unknown>) =>
  `e30.${btoa(JSON.stringify(payload)).replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_")}.sig`;

Deno.test(
  "only a service-role key passes: this function's own, or one the Auth admin API accepts",
  async () => {
    const own = jwt({ role: "service_role", iat: 1 });
    const other = jwt({ role: "service_role", iat: 2 });
    const calls: string[] = [];
    const accept = (ok: boolean) => (token: string) => (
      calls.push(token),
      Promise.resolve(ok)
    );

    assertEquals(
      await isServiceRoleCaller(`Bearer ${own}`, own, accept(false)),
      true,
    );
    assertEquals(calls, [], "the function's own key needs no probe");
    // Another genuine service-role key: accepted by the Auth admin API.
    assertEquals(
      await isServiceRoleCaller(`Bearer ${other}`, own, accept(true)),
      true,
    );
    // A forged service_role token: the Auth admin API refuses it.
    assertEquals(
      await isServiceRoleCaller(`Bearer ${other}`, own, accept(false)),
      false,
    );
    assertEquals(calls, [other, other]);

    calls.length = 0;
    // Anonymous and signed-in tokens, opaque strings and no header never reach the probe.
    for (const header of [
      `Bearer ${jwt({ role: "anon" })}`,
      `Bearer ${jwt({ role: "authenticated", aal: "aal2" })}`,
      "Bearer not-a-jwt",
      "Bearer ",
      "",
      own,
    ])
      assertEquals(
        await isServiceRoleCaller(header, own, accept(true)),
        false,
        header,
      );
    assertEquals(calls, []);
    assertEquals(
      await isServiceRoleCaller(`Bearer ${own}`, undefined, accept(true)),
      false,
    );
    assertEquals(claimedRole(own), "service_role");
    assertEquals(claimedRole("a.b"), null);
  },
);
