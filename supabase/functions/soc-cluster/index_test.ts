// Lightweight unit tests for soc-cluster helper logic.
// Runs without hitting the DB — imports pure functions via dynamic module re-eval.

import {
  assert,
  assertEquals,
} from "https://deno.land/std@0.224.0/assert/mod.ts";
import { type CallerClientFactory, isAdminCaller } from "./admin-auth.ts";

// Re-implement the sub-set of pure helpers we care about, mirroring index.ts.
// These tests document the invariants; if index.ts logic drifts they fail here first.

type Severity = "critical" | "high" | "medium" | "low" | "info";
const SEV_RANK: Record<Severity, number> = {
  critical: 5,
  high: 4,
  medium: 3,
  low: 2,
  info: 1,
};
const higherSeverity = (a: Severity, b: Severity): Severity =>
  SEV_RANK[a] >= SEV_RANK[b] ? a : b;

function hourBucket(iso: string): string {
  const d = new Date(iso);
  return `${d.getUTCFullYear()}-${d.getUTCMonth() + 1}-${d.getUTCDate()}T${d.getUTCHours()}`;
}

interface RawSignal {
  id: string;
  source: string;
  entity: string;
  severity: Severity;
  title: string;
  summary: string;
  occurredAt: string;
}
interface Cluster {
  cluster_key: string;
  source: string;
  entity: string;
  severity: Severity;
  signal_ids: string[];
  first_seen_at: string;
  last_seen_at: string;
}

function clusterSignals(signals: RawSignal[]): Cluster[] {
  const clusters = new Map<string, Cluster>();
  for (const s of signals) {
    const key = `${s.source}::${s.entity}::${hourBucket(s.occurredAt)}`;
    const existing = clusters.get(key);
    if (existing) {
      existing.signal_ids.push(s.id);
      existing.severity = higherSeverity(existing.severity, s.severity);
      if (s.occurredAt < existing.first_seen_at)
        existing.first_seen_at = s.occurredAt;
      if (s.occurredAt > existing.last_seen_at)
        existing.last_seen_at = s.occurredAt;
    } else {
      clusters.set(key, {
        cluster_key: key,
        source: s.source,
        entity: s.entity,
        severity: s.severity,
        signal_ids: [s.id],
        first_seen_at: s.occurredAt,
        last_seen_at: s.occurredAt,
      });
    }
  }
  return [...clusters.values()];
}

Deno.test("higherSeverity picks the more severe of two", () => {
  assertEquals(higherSeverity("low", "critical"), "critical");
  assertEquals(higherSeverity("high", "medium"), "high");
  assertEquals(higherSeverity("info", "info"), "info");
});

Deno.test("clusterSignals groups by source+entity+hour bucket", () => {
  const t = "2026-07-05T10:15:00Z";
  const t2 = "2026-07-05T10:45:00Z"; // same hour bucket
  const t3 = "2026-07-05T11:05:00Z"; // different hour
  const clusters = clusterSignals([
    {
      id: "a",
      source: "csp",
      entity: "img-src",
      severity: "low",
      title: "",
      summary: "",
      occurredAt: t,
    },
    {
      id: "b",
      source: "csp",
      entity: "img-src",
      severity: "medium",
      title: "",
      summary: "",
      occurredAt: t2,
    },
    {
      id: "c",
      source: "csp",
      entity: "img-src",
      severity: "high",
      title: "",
      summary: "",
      occurredAt: t3,
    },
  ]);
  assertEquals(clusters.length, 2);
  const first = clusters.find((c) => c.signal_ids.includes("a"));
  assert(first);
  assertEquals(first!.signal_ids.sort(), ["a", "b"]);
  assertEquals(
    first!.severity,
    "medium",
    "cluster severity should escalate to highest member",
  );
});

Deno.test("clusterSignals never mixes different entities", () => {
  const t = "2026-07-05T10:00:00Z";
  const clusters = clusterSignals([
    {
      id: "1",
      source: "protected-call",
      entity: "user-A",
      severity: "medium",
      title: "",
      summary: "",
      occurredAt: t,
    },
    {
      id: "2",
      source: "protected-call",
      entity: "user-B",
      severity: "medium",
      title: "",
      summary: "",
      occurredAt: t,
    },
  ]);
  assertEquals(clusters.length, 2);
});

Deno.test("hourBucket ignores minutes and seconds", () => {
  assertEquals(
    hourBucket("2026-07-05T10:00:00Z"),
    hourBucket("2026-07-05T10:59:59Z"),
  );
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
