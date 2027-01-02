import { assertEquals, assertStringIncludes } from "jsr:@std/assert@1.0.19";
import { captureHandler } from "../_shared/testing/capture-handler.ts";
import {
  type Caller,
  SERVICE_KEY,
  USER_ID,
  userToken,
  withFakeSupabase,
} from "../_shared/testing/admin-scenarios.ts";
import { hmacHex } from "../_shared/rate-limit.ts";

const handler = await captureHandler(() => import("./index.ts"));
const OTHER_ID = "22222222-2222-4222-8222-222222222222";
const target = { id: OTHER_ID, email: "other@example.com" };
const ADDRESS = "203.0.113.7";
/** What the log keeps in place of the address. */
const NETWORK = await hmacHex(SERVICE_KEY, ADDRESS);
/** Two-step device ids, as the auth service names them. */
const DEVICE = {
  a: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  b: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
  c: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
};

interface Scenario {
  /** The one account that is not active. */
  suspended?: string;
  /** The one account that no longer holds the admin role. */
  demoted?: string;
  /** The issuer's account was deleted, which clears issued_by. */
  issuerDeleted?: boolean;
  /** No token row matches, or the one that does is spent or out of date. */
  token?: "unknown" | "used" | "expired";
  /** Counters that answer "over the limit". */
  over?: string[];
  /** The limiter itself fails. */
  limiterDown?: boolean;
  /** Two-step devices on the account, and the ones that cannot be removed. */
  factors?: string[];
  stuck?: string[];
  factorsUnreadable?: boolean;
  /** What the sign-in service answers a password change with. */
  passwordAnswer?: { status: number; body: unknown };
  /** The issuer's account status cannot be read. */
  issuerUnreadable?: boolean;
  /** The account's backup codes cannot be removed. */
  codesStuck?: boolean;
  /** Calls to end the account's sessions that fail, counted from 1. */
  sessionsStuckAt?: number;
  /** No session on the request. */
  signedOut?: boolean;
}

interface Logged {
  status: string;
  caller_id: string | null;
  ip_address: string | null;
  details: Record<string, unknown>;
}
interface Counted {
  endpoint: string;
  key: string;
  limit: number;
  seconds: number;
}

/** Runs one request and returns the answer with everything it left behind. */
async function attempt(body: unknown, scenario: Scenario = {}) {
  const logged: Logged[] = [];
  const counted: Counted[] = [];
  const removed: string[] = [];
  /** Each change to a token row, in order. */
  const tokenChanges: Record<string, unknown>[] = [];
  /** Filters of each request to remove backup codes. */
  const codesRemoved: string[] = [];
  /** Accounts whose sessions were asked to end. */
  const signedOut: unknown[] = [];
  /** Every request the handler made, as "METHOD last-path-part". */
  const seen: string[] = [];
  let answered: { status: number; body: Record<string, unknown> } | undefined;
  let work: string[] = [];
  await withFakeSupabase(
    {} satisfies Caller,
    async (workRequests) => {
      work = workRequests;
      // Read the bodies before the shared fake answers.
      const fake = globalThis.fetch;
      globalThis.fetch = async (input, init) => {
        const url = new URL(
          input instanceof Request ? input.url : String(input),
        );
        // The call log is written after the answer: not a step of the work.
        if (!url.pathname.endsWith("/edge_function_logs"))
          seen.push(
            `${init?.method ?? "GET"} ${url.pathname.split("/").pop() ?? ""}`,
          );
        if (
          url.pathname.endsWith("/admin_recovery_tokens") &&
          init?.method === "PATCH"
        )
          tokenChanges.push(JSON.parse(String(init.body)));
        if (url.pathname.endsWith("/protected_call_log"))
          logged.push(JSON.parse(String(init?.body)));
        if (url.pathname.endsWith("/rpc/end_account_sessions"))
          signedOut.push(JSON.parse(String(init?.body)));
        if (url.pathname.endsWith("/rpc/rate_limit_hit")) {
          const hit = JSON.parse(String(init?.body));
          counted.push({
            endpoint: hit.p_endpoint,
            key: hit.p_client_key,
            limit: hit.p_limit,
            seconds: hit.p_window_seconds,
          });
        }
        return await fake(input, init);
      };
      try {
        const response = await handler(
          new Request("https://test.local/admin-recovery", {
            method: "POST",
            headers: {
              ...(scenario.signedOut
                ? {}
                : { Authorization: `Bearer ${userToken("aal2")}` }),
              "cf-connecting-ip": ADDRESS,
            },
            body: JSON.stringify(body),
          }),
        );
        answered = { status: response.status, body: await response.json() };
      } finally {
        globalThis.fetch = fake;
      }
    },
    { RESEND_API_KEY: "test-key" },
    (url, method) => {
      if (url.pathname.endsWith("/rpc/rate_limit_hit")) {
        if (scenario.limiterDown)
          return Response.json({ message: "down" }, { status: 500 });
        // The fake cannot see the body here, so it reads the last call.
        return Response.json(
          !scenario.over?.includes(counted.at(-1)?.endpoint ?? ""),
        );
      }
      if (url.pathname.endsWith("/rpc/end_account_sessions"))
        return signedOut.length === scenario.sessionsStuckAt
          ? Response.json({ message: "down" }, { status: 500 })
          : Response.json(2);
      if (url.pathname.endsWith("/protected_call_log"))
        return new Response(null, { status: 201 });
      if (url.pathname.endsWith("/user_roles"))
        return Response.json(
          url.searchParams.get("user_id") === `eq.${scenario.demoted}`
            ? []
            : [{ role: "admin" }],
        );
      if (
        scenario.issuerUnreadable &&
        url.pathname.endsWith("/user_profiles") &&
        url.searchParams.get("user_id") === `eq.${USER_ID}`
      )
        return Response.json({ message: "down" }, { status: 500 });
      if (
        scenario.passwordAnswer &&
        method === "PUT" &&
        url.pathname.endsWith(`/admin/users/${OTHER_ID}`)
      )
        return Response.json(scenario.passwordAnswer.body, {
          status: scenario.passwordAnswer.status,
        });
      if (url.pathname.endsWith("/user_profiles"))
        return Response.json([
          {
            account_status:
              url.searchParams.get("user_id") === `eq.${scenario.suspended}`
                ? "suspended"
                : "active",
          },
        ]);
      if (url.pathname.endsWith("/admin/users"))
        return Response.json({ users: [target] });
      if (url.hostname === "api.resend.com")
        return Response.json({ id: "mail" });
      if (url.pathname.endsWith("/admin_recovery_tokens") && method === "GET")
        return Response.json(
          scenario.token === "unknown"
            ? []
            : [
                {
                  id: "token-row",
                  target_user_id: OTHER_ID,
                  target_email: target.email,
                  issued_by: scenario.issuerDeleted ? null : USER_ID,
                  used_at:
                    scenario.token === "used" ? new Date().toISOString() : null,
                  expires_at: new Date(
                    Date.now() + (scenario.token === "expired" ? -1 : 60_000),
                  ).toISOString(),
                },
              ],
        );
      if (url.pathname.endsWith("/admin_recovery_tokens") && method === "PATCH")
        return Response.json([{ id: "token-row" }]);
      if (url.pathname.endsWith(`/admin/users/${OTHER_ID}/factors`)) {
        if (scenario.factorsUnreadable)
          return Response.json({ message: "down" }, { status: 500 });
        return Response.json((scenario.factors ?? []).map((id) => ({ id })));
      }
      if (url.pathname.endsWith("/mfa_backup_codes") && method === "DELETE") {
        codesRemoved.push(url.search);
        return scenario.codesStuck
          ? Response.json({ message: "down" }, { status: 500 })
          : new Response(null, { status: 204 });
      }
      const factor = /\/factors\/([^/]+)$/.exec(url.pathname)?.[1];
      if (factor && method === "DELETE") {
        if (scenario.stuck?.includes(factor))
          return Response.json({ message: "down" }, { status: 500 });
        removed.push(factor);
        return Response.json({ id: factor });
      }
      return null;
    },
  );
  return {
    ...answered!,
    logged,
    counted,
    removed,
    codesRemoved,
    signedOut,
    tokenChanges,
    work,
    seen,
  };
}

const issue = { action: "issue", email: target.email };
const redeem = {
  action: "redeem",
  email: target.email,
  token: "test-token",
  newPassword: "test-password-long",
};

const cases: [string, unknown, Scenario, number][] = [
  ["an active admin can issue a token", issue, {}, 200],
  [
    "a suspended admin cannot issue a token",
    issue,
    { suspended: USER_ID },
    403,
  ],
  [
    "no token is issued for a suspended admin",
    issue,
    { suspended: OTHER_ID },
    403,
  ],
  ["an active admin can redeem a token", redeem, {}, 200],
  [
    "a suspended admin cannot redeem a token",
    redeem,
    { suspended: OTHER_ID },
    403,
  ],
  [
    "a suspended issuer's token is refused",
    redeem,
    { suspended: USER_ID },
    403,
  ],
  ["a demoted issuer's token is refused", redeem, { demoted: USER_ID }, 403],
  ["a deleted issuer's token is refused", redeem, { issuerDeleted: true }, 403],
];

for (const [name, body, scenario, expected] of cases)
  Deno.test(`admin-recovery: ${name}`, async () => {
    const result = await attempt(body, scenario);
    assertEquals(result.status, expected, JSON.stringify(result.body));
    // Refused calls create no token and change no password. An admin whose
    // request was refused for the account it named leaves a change log row.
    if (expected === 403)
      assertEquals(
        result.work,
        name === "no token is issued for a suspended admin"
          ? ["POST database.test/rest/v1/admin_activity_log"]
          : [],
      );
    // Each one leaves exactly one row, saying what it was.
    assertEquals(
      result.logged.map((row) => row.status),
      [expected === 200 ? "allowed" : "denied"],
    );
  });

Deno.test(
  "admin-recovery: every refused attempt is logged with what was tried and why",
  async () => {
    const refusals: [unknown, Scenario, number, string, string | null][] = [
      [issue, { signedOut: true }, 401, "no_session", null],
      [issue, { suspended: USER_ID }, 403, "not_an_admin", USER_ID],
      [{ action: "issue", email: "nonsense" }, {}, 400, "no_email", USER_ID],
      [
        { action: "issue", email: "nobody@example.com" },
        {},
        404,
        "no_account",
        USER_ID,
      ],
      [issue, { suspended: OTHER_ID }, 403, "target_not_an_admin", USER_ID],
      [redeem, { token: "unknown" }, 401, "invalid_token", null],
      [redeem, { token: "used" }, 401, "invalid_token", null],
      [redeem, { token: "expired" }, 401, "invalid_token", null],
      [
        { ...redeem, email: "someone-else@example.com" },
        {},
        401,
        "invalid_token",
        null,
      ],
      [
        { ...redeem, newPassword: "tiny-pw" },
        {},
        400,
        "password_too_short",
        null,
      ],
      [
        { action: "redeem", email: target.email },
        {},
        400,
        "incomplete_request",
        null,
      ],
      [redeem, { suspended: OTHER_ID }, 403, "target_not_an_admin", null],
      [redeem, { demoted: USER_ID }, 403, "issuer_not_an_admin", null],
    ];
    for (const [body, scenario, status, reason, callerId] of refusals) {
      const result = await attempt(body, scenario);
      assertEquals(result.status, status, reason);
      assertEquals(result.logged.length, 1, reason);
      const row = result.logged[0]!;
      assertEquals(
        [row.status, row.caller_id, row.ip_address, row.details["action"]],
        ["denied", callerId, NETWORK, (body as { action: string }).action],
        reason,
      );
      assertEquals(row.details["reason"], reason);
      // What the caller typed never reaches the log.
      const kept = JSON.stringify(row);
      for (const typed of [
        "test-token",
        "test-password-long",
        "tiny-pw",
        "@",
        "nonsense",
      ])
        assertEquals(kept.includes(typed), false, `${reason}: ${typed}`);
    }
  },
);

Deno.test(
  "admin-recovery: a body that is not an attempt leaves nothing behind",
  async () => {
    for (const body of [{ action: "delete" }, {}, "text", null, 7]) {
      const result = await attempt(body);
      assertEquals(result.status, 400);
      assertEquals([result.logged, result.counted, result.work], [[], [], []]);
    }
  },
);

Deno.test(
  "admin-recovery: one address gets ten attempts an hour at each action",
  async () => {
    const address = await hmacHex(SERVICE_KEY, ADDRESS);
    for (const [body, action] of [
      [redeem, "redeem"],
      [issue, "issue"],
    ] as const) {
      // Within the limit: counted once, by a keyed hash of the address.
      const within = await attempt(body);
      assertEquals(within.counted[0], {
        endpoint: `admin-recovery-${action}`,
        key: address,
        limit: 10,
        seconds: 3600,
      });

      // Over it: refused before the token, the account or the email is read.
      const over = await attempt(body, {
        over: [`admin-recovery-${action}`],
      });
      assertEquals(over.status, 429);
      assertEquals(over.body, {
        error:
          "Too many recovery attempts from this network. Try again in an hour.",
      });
      // The first refusal in the hour is logged, and that is all it does.
      assertEquals(over.seen, [
        "POST rate_limit_hit",
        "POST rate_limit_hit",
        "POST protected_call_log",
      ]);
      assertEquals(
        over.logged.map((row) => [row.status, row.details]),
        [["denied", { action, reason: "too_many_attempts" }]],
      );
      // The ones after it are refused the same way and add no row.
      const again = await attempt(body, {
        over: [`admin-recovery-${action}`, `admin-recovery-${action}-refused`],
      });
      assertEquals(again.status, 429);
      assertEquals(again.seen, ["POST rate_limit_hit", "POST rate_limit_hit"]);
    }
  },
);

Deno.test(
  "admin-recovery: failed attempts on one account stop at ten an hour, a valid token does not",
  async () => {
    const account = await hmacHex(
      SERVICE_KEY,
      `admin-recovery-account:${target.email}`,
    );
    const counter = "admin-recovery-redeem-account";

    // A wrong token counts against the account it names, however it is typed.
    const wrong = await attempt(
      { ...redeem, email: " Other@Example.com " },
      { token: "unknown" },
    );
    assertEquals(wrong.status, 401);
    assertEquals(wrong.counted.at(-1), {
      endpoint: counter,
      key: account,
      limit: 10,
      seconds: 3600,
    });
    // The keys hold a hash, never an email address.
    assertEquals(JSON.stringify(wrong.counted).includes("@"), false);

    // The eleventh failure in the hour is refused, and so is each one after
    // it. Each is logged: the address limit has already let it through, so
    // these rows cannot outnumber that limit.
    for (const _later of ["eleventh", "twelfth"]) {
      const refused = await attempt(redeem, {
        token: "unknown",
        over: [counter],
      });
      assertEquals(refused.status, 429);
      assertEquals(refused.body, {
        error:
          "Too many failed recovery attempts for this account. Try again in an hour.",
      });
      assertEquals(
        refused.logged.map((row) => [row.status, row.details]),
        [["denied", { action: "redeem", reason: "too_many_failed_attempts" }]],
      );
      assertEquals(
        refused.counted.map((hit) => hit.endpoint),
        ["admin-recovery-redeem", counter],
      );
    }

    // The holder of the real token still gets in: the count is of failures.
    const holder = await attempt(redeem, { over: [counter] });
    assertEquals(holder.status, 200);
    assertEquals(
      holder.counted.map((hit) => hit.endpoint),
      ["admin-recovery-redeem"],
    );
  },
);

Deno.test(
  "admin-recovery: a limiter that cannot be read does not lock an admin out",
  async () => {
    const result = await attempt(redeem, { limiterDown: true });
    assertEquals(result.status, 200);
  },
);

Deno.test(
  "admin-recovery: a device that could not be removed is counted, not called cleared",
  async () => {
    const cleared = await attempt(redeem, { factors: [DEVICE.a, DEVICE.b] });
    assertEquals(
      [cleared.status, cleared.body["factorsCleared"], cleared.removed],
      [200, 2, [DEVICE.a, DEVICE.b]],
    );
    assertEquals(
      cleared.logged.map((row) => [row.status, row.details]),
      [
        [
          "allowed",
          {
            action: "redeem",
            reason: "account_recovered",
            target_user_id: OTHER_ID,
          },
        ],
      ],
    );

    const stuck = await attempt(redeem, {
      factors: [DEVICE.a, DEVICE.b, DEVICE.c],
      stuck: [DEVICE.b, DEVICE.c],
    });
    assertEquals(stuck.status, 500);
    assertEquals(stuck.body, {
      error:
        "The password was changed, but 2 of 3 two-step devices could not be removed. Ask for a new recovery token and try again.",
      factorsCleared: 1,
      factorsLeft: 2,
    });
    assertEquals(stuck.removed, [DEVICE.a]);
    assertEquals(
      stuck.logged.map((row) => [row.status, row.details["reason"]]),
      [["error", "devices_left"]],
    );

    const unread = await attempt(redeem, { factorsUnreadable: true });
    assertEquals(unread.status, 500);
    assertEquals(
      unread.body["error"],
      "The password was changed, but the two-step devices could not be read, so none was removed. Ask for a new recovery token and try again.",
    );
    assertEquals(
      unread.logged.map((row) => [row.status, row.details["reason"]]),
      [["error", "devices_not_read"]],
    );
  },
);

Deno.test(
  "admin-recovery: a password the sign-in service refuses gives the token back",
  async () => {
    const refused = await attempt(redeem, {
      factors: [DEVICE.a],
      passwordAnswer: {
        status: 422,
        body: { code: 422, error_code: "weak_password", msg: "too weak" },
      },
    });
    assertEquals(refused.status, 400);
    assertEquals(refused.body, {
      error:
        "That password was not accepted. It may be over 72 characters, easy to guess or known from a data leak. Your token still works until it expires: choose another password.",
    });
    // Spent, with the network by its keyed hash and never its address.
    assertEquals(refused.tokenChanges[0]?.["redeemed_ip"], NETWORK);
    // Then given back. No device is touched.
    assertEquals(
      refused.tokenChanges.map((change) => change["used_at"] === null),
      [false, true],
    );
    assertEquals(refused.removed, []);
    assertEquals(
      refused.logged.map((row) => [row.status, row.details["reason"]]),
      [["denied", "password_refused"]],
    );
  },
);

Deno.test(
  "admin-recovery: a fault while the password changes keeps the token spent and says so",
  async () => {
    // The change may have gone through, so the token stays single use.
    const fault = await attempt(redeem, {
      passwordAnswer: { status: 500, body: { msg: "down" } },
    });
    assertEquals(
      [fault.status, fault.body["error"]],
      [
        500,
        "The password could not be changed. Ask for a new recovery token and try again.",
      ],
    );
    assertEquals(fault.tokenChanges.length, 1);
  },
);

Deno.test(
  "admin-recovery: a check that cannot be made does not spend the token",
  async () => {
    const result = await attempt(redeem, { issuerUnreadable: true });
    assertEquals([result.status, result.tokenChanges], [500, []]);
    assertEquals(result.work, []);
  },
);

Deno.test(
  "admin-recovery: the account's unused backup codes go with its devices",
  async () => {
    const back = await attempt(redeem, { factors: [DEVICE.a] });
    assertEquals(
      [back.status, back.codesRemoved],
      [200, [`?user_id=eq.${OTHER_ID}&used_at=is.null`]],
    );
    // Codes that would not go do not keep the admin out, and are not hidden.
    const stuck = await attempt(redeem, {
      factors: [DEVICE.a],
      codesStuck: true,
    });
    assertEquals([stuck.status, stuck.removed], [200, [DEVICE.a]]);
    assertEquals(
      [back.body["backupCodesLeft"], stuck.body["backupCodesLeft"]],
      [false, true],
    );
    assertStringIncludes(
      String(stuck.body["message"]),
      "Your old backup codes could not be removed.",
    );
    // A password that was refused changes nothing.
    const refused = await attempt(redeem, {
      passwordAnswer: { status: 422, body: { msg: "too weak" } },
    });
    assertEquals([refused.status, refused.codesRemoved], [400, []]);
  },
);

Deno.test(
  "admin-recovery: the account is signed out everywhere, before its devices go and once after",
  async () => {
    const account = { p_user_id: OTHER_ID };
    const back = await attempt(redeem, { factors: [DEVICE.a] });
    assertEquals([back.status, back.signedOut], [200, [account, account]]);
    // The order matters: devices go only from an account nobody is signed in to.
    const steps = back.seen.filter(
      (step) =>
        step.startsWith("PUT ") ||
        step.startsWith("DELETE ") ||
        step === "POST end_account_sessions",
    );
    assertEquals(steps, [
      `PUT ${OTHER_ID}`,
      "POST end_account_sessions",
      "DELETE mfa_backup_codes",
      `DELETE ${DEVICE.a}`,
      "POST end_account_sessions",
    ]);

    // A password that was refused signs nobody out.
    const refused = await attempt(redeem, {
      passwordAnswer: { status: 422, body: { msg: "too weak" } },
    });
    assertEquals([refused.status, refused.signedOut], [400, []]);
  },
);

Deno.test(
  "admin-recovery: an account that could not be signed out is never called recovered",
  async () => {
    const first = await attempt(redeem, {
      factors: [DEVICE.a],
      sessionsStuckAt: 1,
    });
    assertEquals(
      [first.status, first.removed, first.codesRemoved],
      [500, [], []],
    );
    assertStringIncludes(
      String(first.body["error"]),
      "its two-step devices were left in place. Ask for a new recovery token",
    );
    assertEquals(
      first.logged.map((row) => [row.status, row.details["reason"]]),
      [["error", "sessions_not_ended"]],
    );

    const last = await attempt(redeem, {
      factors: [DEVICE.a],
      sessionsStuckAt: 2,
    });
    assertEquals([last.status, last.removed], [500, [DEVICE.a]]);
    assertStringIncludes(
      String(last.body["error"]),
      "Sign in with the new password, then sign out",
    );
    assertEquals(
      last.logged.map((row) => [row.status, row.details["reason"]]),
      [["error", "sessions_left"]],
    );
  },
);
