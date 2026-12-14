// Unit tests for the soc-cluster incident rules and the admin check.
// The rules are imported from cluster.ts, the same module index.ts runs.

import {
  assert,
  assertEquals,
} from "https://deno.land/std@0.224.0/assert/mod.ts";
import { type CallerClientFactory, isAdminCaller } from "./admin-auth.ts";
import {
  clusterSignals,
  findOpenIncident,
  higherSeverity,
  hourBucket,
  incidentKind,
  mergeIntoIncident,
  type OpenIncident,
  type RawSignal,
  scraperAlertsCleared,
} from "./cluster.ts";

const signal = (id: string, at: string, extra: Partial<RawSignal> = {}): RawSignal => ({
  id,
  source: "scraper-alert",
  entity: "randox:broken_url",
  severity: "medium",
  title: "t",
  summary: "s",
  occurredAt: at,
  ...extra,
});
const incident = (extra: Partial<OpenIncident> = {}): OpenIncident => ({
  id: "inc-1",
  cluster_key: "scraper-alert::randox:broken_url::2026-12-13T9",
  signal_count: 1,
  sample_signal_ids: ["a"],
  severity: "medium",
  last_seen_at: "2026-12-13T09:10:00Z",
  ...extra,
});

Deno.test("higherSeverity picks the more severe of two", () => {
  assertEquals(higherSeverity("low", "critical"), "critical");
  assertEquals(higherSeverity("high", "medium"), "high");
  assertEquals(higherSeverity("info", "info"), "info");
});

Deno.test("signals for one source and entity form one cluster across hours", () => {
  const clusters = clusterSignals([
    signal("a", "2026-12-13T09:10:00Z"),
    signal("b", "2026-12-13T10:05:00Z", { severity: "high" }),
    signal("c", "2026-12-14T02:00:00Z"),
  ]);
  assertEquals(clusters.length, 1);
  const [c] = clusters;
  assertEquals(c?.signals.map((s) => s.id), ["a", "b", "c"]);
  assertEquals(
    [c?.severity, c?.first_seen_at, c?.last_seen_at, c?.kind],
    ["high", "2026-12-13T09:10:00Z", "2026-12-14T02:00:00Z", "base"],
  );
});

Deno.test("clusterSignals never mixes different entities or sources", () => {
  const clusters = clusterSignals([
    signal("a", "2026-12-13T09:10:00Z"),
    signal("b", "2026-12-13T09:11:00Z", { entity: "medichecks:broken_url" }),
    signal("c", "2026-12-13T09:12:00Z", { source: "cron" }),
  ]);
  assertEquals(clusters.length, 3);
});

Deno.test("hourBucket ignores minutes and seconds", () => {
  assertEquals(
    hourBucket("2026-07-05T10:00:00Z"),
    hourBucket("2026-07-05T10:59:59Z"),
  );
});

Deno.test("a new hour joins the open incident instead of opening another", () => {
  const [cluster] = clusterSignals([
    signal("a", "2026-12-13T09:10:00Z"),
    signal("b", "2026-12-13T15:00:00Z"),
  ]);
  assert(cluster);
  // The open incident was created under an older, hour-stamped key.
  const open = findOpenIncident([incident()], cluster);
  assertEquals(open?.id, "inc-1");
  const merge = mergeIntoIncident(incident(), cluster);
  assertEquals(merge?.added, 1);
  assertEquals(merge?.new_ids, ["b"]);
  assertEquals(merge?.patch, {
    signal_count: 2,
    sample_signal_ids: ["a", "b"],
    severity: "medium",
    last_seen_at: "2026-12-13T15:00:00Z",
  });
  // The same signals on the next run add nothing.
  assertEquals(
    mergeIntoIncident(
      incident({ ...merge!.patch }),
      cluster,
    ),
    null,
  );
});

Deno.test("no open incident for the source and entity means create one", () => {
  const [cluster] = clusterSignals([signal("a", "2026-12-13T09:10:00Z")]);
  assert(cluster);
  assertEquals(findOpenIncident([], cluster), null);
});

Deno.test("anomaly, pattern and base incidents never share one incident", () => {
  assertEquals(incidentKind("scraper-alert::randox:broken_url::2026-12-13T9"), "base");
  assertEquals(incidentKind("anomaly::csp::img-src::2026-12-13T9"), "anomaly");
  assertEquals(
    incidentKind("pattern::csp-burst::img-src::2026-12-13T9"),
    "pattern:csp-burst",
  );
  const [base] = clusterSignals([signal("a", "2026-12-13T09:10:00Z")]);
  assert(base);
  const anomaly = { ...base, kind: "anomaly" };
  const candidates = [
    incident({ id: "base-incident" }),
    incident({
      id: "anomaly-old",
      cluster_key: "anomaly::scraper-alert::randox:broken_url::2026-12-13T8",
      last_seen_at: "2026-12-13T08:00:00Z",
    }),
    incident({
      id: "anomaly-new",
      cluster_key: "anomaly::scraper-alert::randox:broken_url::2026-12-13T9",
      last_seen_at: "2026-12-13T09:00:00Z",
    }),
  ];
  assertEquals(findOpenIncident(candidates, base)?.id, "base-incident");
  // The same anomaly an hour later attaches to the most recent open one.
  assertEquals(findOpenIncident(candidates, anomaly)?.id, "anomaly-new");
});

Deno.test("samples stop at 20 and a full incident only counts later signals", () => {
  const samples = Array.from({ length: 20 }, (_, n) => `s${n}`);
  const full = incident({
    sample_signal_ids: samples,
    signal_count: 30,
    last_seen_at: "2026-12-13T12:00:00Z",
  });
  const [cluster] = clusterSignals([
    signal("old-unsampled", "2026-12-13T11:00:00Z"),
    signal("later", "2026-12-13T13:00:00Z"),
  ]);
  assert(cluster);
  const merge = mergeIntoIncident(full, cluster);
  assertEquals([merge?.added, merge?.patch.signal_count], [1, 31]);
  assertEquals(merge?.patch.sample_signal_ids, samples);
});

Deno.test("a scraper-alert incident clears only when every alert is acknowledged", () => {
  const rows = (a: boolean, b: boolean) => [
    { id: "a", acknowledged: a },
    { id: "b", acknowledged: b },
  ];
  assertEquals(scraperAlertsCleared(["a", "b"], rows(true, true)), true);
  assertEquals(scraperAlertsCleared(["a", "b"], rows(true, false)), false);
  // An alert that was deleted counts as cleared.
  assertEquals(scraperAlertsCleared(["a", "gone"], rows(true, true)), true);
  assertEquals(scraperAlertsCleared([], rows(true, true)), false);
  assertEquals(scraperAlertsCleared(null, []), false);
});

// --- Admin JWT path: has_role runs as the caller, never as service role ---

interface FactoryCall {
  key: string;
  authorization: string;
}

function fakeFactory(
  sub: unknown,
  roleResult: { data: unknown; error: unknown },
  calls: FactoryCall[],
  rpcCalls: Array<{ _user_id: string; _role: string }>,
): CallerClientFactory {
  return (_url, key, options) => {
    calls.push({ key, authorization: options.global.headers.Authorization });
    return {
      auth: {
        getClaims: () => Promise.resolve({ data: { claims: { sub } } }),
      },
      rpc: (_name, args) => {
        rpcCalls.push(args);
        return Promise.resolve(roleResult);
      },
    };
  };
}

Deno.test(
  "admin check calls has_role with the caller's own token",
  async () => {
    const calls: FactoryCall[] = [];
    const rpcCalls: Array<{ _user_id: string; _role: string }> = [];
    const ok = await isAdminCaller(
      "https://example.test",
      "anon-key",
      "Bearer caller-jwt",
      fakeFactory("user-1", { data: true, error: null }, calls, rpcCalls),
    );
    assert(ok);
    assertEquals(calls, [
      { key: "anon-key", authorization: "Bearer caller-jwt" },
    ]);
    assertEquals(rpcCalls, [{ _user_id: "user-1", _role: "admin" }]);
  },
);

Deno.test(
  "admin check refuses when has_role is false, errors or has no subject",
  async () => {
    const run = (sub: unknown, result: { data: unknown; error: unknown }) =>
      isAdminCaller(
        "https://example.test",
        "anon-key",
        "Bearer caller-jwt",
        fakeFactory(sub, result, [], []),
      );
    // An admin whose session has not completed the two-step check gets false
    // from has_role, because the database reads the caller's aal.
    assertEquals(await run("user-1", { data: false, error: null }), false);
    assertEquals(
      await run("user-1", { data: true, error: { message: "x" } }),
      false,
    );
    assertEquals(await run(undefined, { data: true, error: null }), false);
  },
);

Deno.test(
  "admin check refuses a missing or non-bearer Authorization header",
  async () => {
    const calls: FactoryCall[] = [];
    const factory = fakeFactory(
      "user-1",
      { data: true, error: null },
      calls,
      [],
    );
    assertEquals(
      await isAdminCaller("https://example.test", "anon-key", "", factory),
      false,
    );
    assertEquals(
      await isAdminCaller(
        "https://example.test",
        "anon-key",
        "Basic abc",
        factory,
      ),
      false,
    );
    assertEquals(calls.length, 0);
  },
);
