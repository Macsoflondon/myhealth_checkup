import { assertEquals } from "jsr:@std/assert@1.0.19";
import { captureHandler } from "../_shared/testing/capture-handler.ts";
import {
  type Caller,
  SERVICE_KEY,
  userToken,
  withFakeSupabase,
} from "../_shared/testing/admin-scenarios.ts";
import { findingsFrom } from "./findings.ts";

const handler = await captureHandler(() => import("./index.ts"));
// The live answer on 29/12/2026, shortened.
const FACTS = {
  tables: 100,
  tables_without_rls: [] as string[],
  tables_without_policies: ["mhc_manual_runs"],
  definer_functions_without_path: [] as string[],
  public_buckets: ["provider-test-images"],
};

async function scan(
  options: {
    facts?: unknown;
    previous?: unknown;
    previousFails?: boolean;
    token?: string;
    caller?: Caller;
    emailFails?: boolean;
  } = {},
) {
  const stored: Array<Record<string, unknown>> = [];
  const mails: Array<Record<string, unknown>> = [];
  let result: { status: number; body: Record<string, unknown> } | undefined;
  await withFakeSupabase(
    options.caller ?? {},
    async () => {
      const fake = globalThis.fetch;
      globalThis.fetch = async (input, init) => {
        const request = new Request(input, init);
        if (
          request.method === "POST" &&
          request.url.includes("/security_scan_snapshots")
        )
          stored.push(
            (await request.clone().json()) as Record<string, unknown>,
          );
        if (request.url.endsWith("/security-alert-notify"))
          mails.push((await request.clone().json()) as Record<string, unknown>);
        return await fake(input, init);
      };
      const token = options.token ?? SERVICE_KEY;
      const response = await handler(
        new Request("https://test.local/security-scan-snapshot", {
          method: "POST",
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        }),
      );
      result = { status: response.status, body: await response.json() };
    },
    {},
    (url, method) => {
      if (url.pathname.endsWith("/auth/v1/admin/users"))
        return Response.json({}, { status: 401 });
      if (url.pathname.endsWith("/rpc/security_scan_facts"))
        return options.facts === "missing"
          ? Response.json(
              { code: "PGRST202", message: "no function" },
              { status: 404 },
            )
          : Response.json(options.facts ?? FACTS);
      if (url.pathname.endsWith("/security-alert-notify"))
        return Response.json({}, { status: options.emailFails ? 502 : 200 });
      if (!url.pathname.endsWith("/security_scan_snapshots")) return null;
      if (method === "POST")
        return Response.json({ id: "s", scanned_at: "2026-12-29T13:00:00Z" });
      return options.previousFails
        ? Response.json({ message: "down" }, { status: 500 })
        : Response.json([
            { findings: options.previous ?? findingsFrom(FACTS) },
          ]);
    },
  );
  return { ...result!, stored, mails };
}

Deno.test(
  "the kit picture store is public on purpose; an unchanged scan is quiet",
  async () => {
    const { status, body, stored, mails } = await scan();
    assertEquals(
      [status, body["total_findings"], body["error_count"]],
      [200, 1, 0],
    );
    assertEquals([stored[0]?.["has_diff"], mails], [false, []]);
  },
);

Deno.test(
  "a table opened, or the health file store made public, is an error and is emailed once",
  async () => {
    const facts = {
      ...FACTS,
      tables_without_rls: ["user_profiles"],
      public_buckets: ["provider-test-images", "test-results"],
    };
    const first = await scan({ facts });
    assertEquals(first.body["error_count"], 2);
    assertEquals(
      first.mails.map((mail) => [mail["alert_type"], mail["subject"]]),
      [["rls_failure", "[MHC] Access rule check failed: 2 new findings"]],
    );
    assertEquals(
      (first.mails[0]?.["lines"] as string[]).map((line) => line.split(".")[0]),
      ['Storage bucket "test-results" is public', "RLS disabled on public"],
    );
    const again = await scan({ facts, previous: findingsFrom(facts) });
    assertEquals([again.body["error_count"], again.mails], [2, []]);
    assertEquals((await scan({ facts, emailFails: true })).status, 200);
  },
);

Deno.test(
  "a scan that cannot read the rules fails and stores nothing",
  async () => {
    // It used to store "no findings" for the checks it could not make.
    for (const options of [
      { facts: "missing" },
      { facts: { ...FACTS, tables_without_rls: null } },
      { facts: {} },
      { previousFails: true },
    ]) {
      const { status, stored, mails } = await scan(options);
      assertEquals([status, stored, mails], [500, [], []]);
    }
  },
);

Deno.test(
  "only the service role and an admin with two-step sign-in may scan",
  async () => {
    assertEquals((await scan({ token: userToken("aal2") })).status, 200);
    const cases: Array<[string, Caller, number]> = [
      ["", {}, 401],
      [userToken("aal1"), {}, 403],
      [userToken("aal2"), { isAdmin: false }, 403],
      [userToken("aal2"), { status: "suspended" }, 403],
    ];
    for (const [token, caller, expected] of cases) {
      const { status, stored } = await scan({ token, caller });
      assertEquals([status, stored], [expected, []]);
    }
  },
);
