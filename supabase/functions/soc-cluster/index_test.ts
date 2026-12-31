// Unit tests for the soc-cluster incident rules and the admin check.
// The rules are imported from cluster.ts, the same module index.ts runs.

import {
  assert,
  assertEquals,
} from "https://deno.land/std@0.224.0/assert/mod.ts";
import { type CallerClientFactory, isAdminCaller } from "./admin-auth.ts";
import {
  automaticCloseNote,
  type ClosedIncident,
  clusterSignals,
  dropResolvedSignals,
  edgeFailureSeverity,
  findAnomalies,
  findOpenIncident,
  refusedCaller,
  incidentAlert,
  shouldNotifyIncident,
  higherSeverity,
  hourBucket,
  incidentKind,
  mergeIntoIncident,
  type OpenIncident,
  type RawSignal,
  scraperAlertsCleared,
} from "./cluster.ts";

const signal = (
  id: string,
  at: string,
  extra: Partial<RawSignal> = {},
): RawSignal => ({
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

Deno.test(
  "signals for one source and entity form one cluster across hours",
  () => {
    const clusters = clusterSignals([
      signal("a", "2026-12-13T09:10:00Z"),
      signal("b", "2026-12-13T10:05:00Z", { severity: "high" }),
      signal("c", "2026-12-14T02:00:00Z"),
    ]);
    assertEquals(clusters.length, 1);
    const [c] = clusters;
    assertEquals(
      c?.signals.map((s) => s.id),
      ["a", "b", "c"],
    );
    assertEquals(
      [c?.severity, c?.first_seen_at, c?.last_seen_at, c?.kind],
      ["high", "2026-12-13T09:10:00Z", "2026-12-14T02:00:00Z", "base"],
    );
  },
);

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

Deno.test(
  "a new hour joins the open incident instead of opening another",
  () => {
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
      mergeIntoIncident(incident({ ...merge!.patch }), cluster),
      null,
    );
  },
);

Deno.test("no open incident for the source and entity means create one", () => {
  const [cluster] = clusterSignals([signal("a", "2026-12-13T09:10:00Z")]);
  assert(cluster);
  assertEquals(findOpenIncident([], cluster), null);
});

Deno.test(
  "anomaly, pattern and base incidents never share one incident",
  () => {
    assertEquals(
      incidentKind("scraper-alert::randox:broken_url::2026-12-13T9"),
      "base",
    );
    assertEquals(
      incidentKind("anomaly::csp::img-src::2026-12-13T9"),
      "anomaly",
    );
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
  },
);

Deno.test(
  "samples stop at 20 and a full incident only counts later signals",
  () => {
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
  },
);

Deno.test(
  "a scraper-alert incident clears only when every alert is acknowledged",
  () => {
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
  },
);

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

const closed = (extra: Partial<ClosedIncident> = {}): ClosedIncident => ({
  cluster_key: "scraper-alert::randox:broken_url::2026-12-13T9",
  sample_signal_ids: ["a", "b"],
  closed_at: "2026-12-14T12:00:00Z",
  ...extra,
});

Deno.test(
  "a resolved incident is not re-opened by the signals it covered",
  () => {
    const [cluster] = clusterSignals([
      signal("a", "2026-12-14T05:00:00Z"),
      signal("b", "2026-12-14T05:10:00Z"),
    ]);
    assert(cluster);
    assertEquals(dropResolvedSignals(cluster, [closed()]), null);
    // Suppressed incidents hold in the same way.
    assertEquals(
      dropResolvedSignals(cluster, [closed({ sample_signal_ids: null })]),
      null,
    );
  },
);

Deno.test(
  "signals older than the resolution are dropped even when not sampled",
  () => {
    const [cluster] = clusterSignals([
      signal("z", "2026-12-14T11:59:00Z"),
      signal("y", "2026-12-14T12:00:00Z"),
    ]);
    assert(cluster);
    assertEquals(dropResolvedSignals(cluster, [closed()]), null);
  },
);

Deno.test(
  "a new signal after the resolution opens an incident with only that signal",
  () => {
    const [cluster] = clusterSignals([
      signal("a", "2026-12-14T05:00:00Z"),
      signal("old", "2026-12-14T09:00:00Z"),
      signal("new", "2026-12-14T13:30:00Z", { severity: "high" }),
      // Sampled by the resolved incident, so it stays covered whatever its time.
      signal("b", "2026-12-14T14:00:00Z"),
    ]);
    assert(cluster);
    const left = dropResolvedSignals(cluster, [
      closed({ closed_at: "2026-12-13T00:00:00Z" }),
      closed({ sample_signal_ids: [] }),
    ]);
    assertEquals(left?.signals, [{ id: "new", at: "2026-12-14T13:30:00Z" }]);
    assertEquals(
      [left?.first_seen_at, left?.last_seen_at],
      ["2026-12-14T13:30:00Z", "2026-12-14T13:30:00Z"],
    );
  },
);

Deno.test(
  "resolved incidents of another kind, or none, leave a cluster untouched",
  () => {
    const [cluster] = clusterSignals([signal("a", "2026-12-14T05:00:00Z")]);
    assert(cluster);
    assertEquals(dropResolvedSignals(cluster, []), cluster);
    assertEquals(
      dropResolvedSignals(cluster, [
        closed({
          cluster_key:
            "anomaly::scraper-alert::randox:broken_url::2026-12-14T5",
        }),
      ]),
      cluster,
    );
    // An anomaly cluster is held by a resolved anomaly incident.
    assertEquals(
      dropResolvedSignals({ ...cluster, kind: "anomaly" }, [
        closed({
          cluster_key:
            "anomaly::scraper-alert::randox:broken_url::2026-12-14T5",
        }),
      ]),
      null,
    );
  },
);

Deno.test(
  "a critical or high incident emails once: when it opens or becomes one",
  () => {
    const all = ["critical", "high", "medium", "low", "info"] as const;
    assertEquals(
      all.map((severity) => shouldNotifyIncident({ severity, source: "csp" })),
      [true, true, false, false, false],
    );
    // Joining an open incident: only when it was not urgent before.
    assertEquals(
      all.map((before) =>
        shouldNotifyIncident({ severity: "high", source: "csp" }, before),
      ),
      [false, false, true, true, true],
    );
    // Failed scheduled jobs are emailed by the health check.
    assertEquals(
      shouldNotifyIncident({ severity: "high", source: "cron" }),
      false,
    );
    assertEquals(
      shouldNotifyIncident({
        severity: "critical",
        source: "edge-function",
        jobFailure: true,
      }),
      false,
    );
  },
);

Deno.test(
  "a cluster counts as a job failure only when every signal is one",
  () => {
    const one = (id: string, jobFailure: boolean) => ({
      ...signal(id, "2026-12-28T06:00:00Z", { source: "edge-function" }),
      jobFailure,
    });
    assertEquals(
      clusterSignals([one("a", true), one("b", true)])[0]?.jobFailure,
      true,
    );
    assertEquals(
      clusterSignals([one("a", true), one("b", false)])[0]?.jobFailure,
      false,
    );
  },
);

Deno.test("an incident closes only once its cause has stopped", () => {
  const now = Date.parse("2026-12-29T12:30:00Z");
  const hoursAgo = (hours: number) =>
    new Date(now - hours * 3_600_000).toISOString();
  const note = (
    source: string,
    severity: string,
    quietHours: number,
    workedHoursAgo: number | null = null,
  ) =>
    automaticCloseNote(
      { source, severity, last_seen_at: hoursAgo(quietHours) },
      now,
      workedHoursAgo === null ? null : hoursAgo(workedHoursAgo),
    );
  const worked =
    "Closed automatically: nothing new for 24 hours, and it has worked since.";
  // Our own functions and jobs: 24 quiet hours and a good run since.
  assertEquals(note("edge-function", "high", 30, 0.2), worked);
  assertEquals(note("cron", "medium", 24, 1), worked);
  assertEquals(note("edge-function", "medium", 23.9, 1), null);
  // Still failing, or not called since: the last good run is older.
  assertEquals(note("edge-function", "medium", 100, 101), null);
  assertEquals(note("edge-function", "medium", 100), null);
  assertEquals(note("cron", "high", 1000), null);
  assertEquals(
    note("edge-function", "low", 14 * 24),
    "Closed automatically: nothing new for 14 days, and nothing has called it since.",
  );
  // Refused calls and CSP reports: medium and lower after 72 hours.
  const quiet = "Closed automatically: no new signal for 72 hours.";
  for (const source of ["protected-call", "csp"]) {
    assertEquals(note(source, "medium", 72), quiet, source);
    assertEquals(note(source, "low", 71), null, source);
    // A person closes these, however long they are quiet.
    assertEquals(note(source, "high", 5000, 1), null, source);
  }
  // One open alert stands for a problem that lasts, so silence proves nothing.
  for (const source of ["scraper-alert", "operational-alert"])
    assertEquals(note(source, "low", 5000, 1), null, source);
  // A burst of refused calls can be someone trying. A person closes it.
  const refused = (severity: string) =>
    automaticCloseNote(
      { source: "edge-function", severity, last_seen_at: hoursAgo(30) },
      now,
      hoursAgo(1),
      true,
    );
  assertEquals([refused("high"), refused("medium")], [null, worked]);
  for (const source of ["edge-function", "cron", "csp"])
    assertEquals(note(source, "critical", 5000, 1), null, source);
  assertEquals(
    automaticCloseNote(
      { source: "csp", severity: "low", last_seen_at: "?" },
      now,
      null,
    ),
    null,
  );
});

Deno.test(
  "an incident email says what happened, with the SOC watch link",
  () => {
    const [cluster] = clusterSignals([
      signal("a", "2026-12-14T05:00:00Z", {
        severity: "high",
        title: "Cron failure · mhc-edge",
      }),
      signal("b", "2026-12-14T05:10:00Z"),
    ]);
    assert(cluster);
    assertEquals(incidentAlert(cluster), {
      alert_type: "soc_incident_opened",
      subject: "[MHC] Cron failure · mhc-edge",
      lines: [
        "Severity: high",
        `What happened: ${cluster.summary}`,
        "Source: scraper-alert",
        "Entity: randox:broken_url",
        "Signal count: 2",
        "SOC watch: https://myhealthcheckup.co.uk/control/soc-watch",
      ],
    });
  },
);

Deno.test("a call that threw is as bad as one that answered 500", () => {
  // withInvocationLog stores a thrown handler as status "error", no HTTP status.
  assertEquals(
    edgeFailureSeverity({ status: "error", http_status: null }),
    "high",
  );
  assertEquals(edgeFailureSeverity({ status: "error" }), "high");
  assertEquals(
    [500, 502, 599].map((http_status) =>
      edgeFailureSeverity({ status: "error", http_status }),
    ),
    ["high", "high", "high"],
  );
  // A scheduled call refused with a 4xx is an error of ours, a lesser one.
  assertEquals(
    edgeFailureSeverity({ status: "error", http_status: 401 }),
    "medium",
  );
  assertEquals(
    edgeFailureSeverity({ status: "success", http_status: 200 }),
    "info",
  );
  assertEquals(edgeFailureSeverity({ status: "success" }), "info");
  assertEquals(edgeFailureSeverity({}), "info");
});

const NOW = "2026-12-31T10:30:00.000Z";
const HOUR_AGO = "2026-12-31T09:30:00.000Z";
const surges = (
  hour: number,
  week: number | null,
  recent: RawSignal[] = [],
  source = "edge-function",
  entity = "mhc-page-scrape",
) =>
  findAnomalies({
    hour: [{ source, entity, signals: hour }],
    week: week === null ? [] : [{ source, entity, signals: week }],
    recent,
    nowIso: NOW,
    hourAgoIso: HOUR_AGO,
  });

Deno.test(
  "a surge is at least five signals and four times the week's hourly average",
  () => {
    assertEquals(surges(4, 4), []);
    // A quiet week is counted as one signal every two hours.
    assertEquals(surges(5, 5).length, 1);
    assertEquals(surges(5, null).length, 1);
    // 1,680 in the week is 10 an hour: 39 is not four times that, 40 is.
    assertEquals(surges(39, 1680), []);
    assertEquals(surges(40, 1680).length, 1);
    // A count that is not a number is never a surge.
    assertEquals(surges(Number.NaN, 0), []);
    const [surge] = surges(40, 1680);
    assertEquals(
      [surge?.kind, surge?.cluster_key, surge?.title, surge?.summary],
      [
        "anomaly",
        "anomaly::edge-function::mhc-page-scrape::2026-12-31T10",
        "Anomaly · 40 edge-function signals for mhc-page-scrape",
        "40 signals in last hour vs baseline of 10.00/h (ratio 4.0x)",
      ],
    );
  },
);

Deno.test(
  "a surge takes its samples, last time and job label from the rows read",
  () => {
    const row = (id: string, at: string, jobFailure: boolean): RawSignal => ({
      ...signal(id, at, {
        source: "edge-function",
        entity: "mhc-page-scrape",
        severity: "high",
      }),
      jobFailure,
    });
    const other = signal("z", "2026-12-31T10:29:00Z", {
      source: "edge-function",
      entity: "another-function",
    });
    const rows = [
      row("a", "2026-12-31T09:40:00Z", true),
      row("b", "2026-12-31T10:20:00Z", true),
      other,
    ];
    const [surge] = surges(6, 6, rows);
    assertEquals(surge?.signals, [
      { id: "a", at: "2026-12-31T09:40:00Z" },
      { id: "b", at: "2026-12-31T10:20:00Z" },
    ]);
    assertEquals(
      [surge?.first_seen_at, surge?.last_seen_at, surge?.jobFailure],
      [HOUR_AGO, "2026-12-31T10:20:00Z", true],
    );
    // One call that was not a scheduled job, and the surge is emailed.
    assertEquals(
      surges(6, 6, [...rows, row("c", "2026-12-31T10:00:00Z", false)])[0]
        ?.jobFailure,
      false,
    );
    // No row in hand (the read was cut off): counted all the same, with no
    // sample, and never taken for a failed job.
    const [bare] = surges(6, 6);
    assertEquals(
      [bare?.signals, bare?.last_seen_at, bare?.jobFailure],
      [[], NOW, false],
    );
  },
);

Deno.test(
  "a refused call is named by account, else by network, never by hash",
  () => {
    const hash = "3fa9c2d4e1b0".padEnd(64, "a");
    assertEquals(refusedCaller({ caller_id: "u1", ip_address: hash }), "u1");
    assertEquals(refusedCaller({ ip_address: hash }), "network:3fa9c2d4e1b0");
    assertEquals(
      refusedCaller({ caller_id: null, ip_address: null }),
      "unknown",
    );
    // A row from before the hash, as soc_signal_counts() names it.
    assertEquals(refusedCaller({ ip_address: "203.0.113.9" }), "203.0.113.9");
  },
);
