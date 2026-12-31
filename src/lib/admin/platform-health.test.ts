import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type {
  HealthCheck,
  PlatformHealthFigures,
} from "@/api/supabase/control-figures.api";
import type { PriceSyncStatusRow } from "@/api/supabase/priceSync.api";
import { platformHealth, staleSyncReason, syncState } from "./platform-health";

const NOW = Date.parse("2026-12-29T13:00:00Z");

const check = (
  check_id: string,
  over: Partial<HealthCheck> = {},
): HealthCheck => ({
  check_id,
  label: check_id,
  status: "ok",
  detail: null,
  consecutive_failures: 0,
  failing_since: null,
  last_checked_at: "2026-12-29T12:50:00Z",
  ...over,
});

const figures = (
  over: Partial<PlatformHealthFigures> = {},
): PlatformHealthFigures => ({
  measured_at: "2026-12-29T13:00:00Z",
  checks: [check("site:a"), check("cron:x"), check("price_sync:randox")],
  incidents: { critical: 0, high: 0, medium: 0, low: 0 },
  open_alerts: 0,
  catalogue: {
    listed_tests: 739,
    providers: 9,
    master_tests: 493,
    provider_links: 520,
  },
  price_syncs: { runs: 60, failed: 0, partial: 0, last_started_at: null },
  ...over,
});

const sync = (over: Partial<PriceSyncStatusRow> = {}): PriceSyncStatusRow => ({
  provider_id: "randox",
  active_tests: 44,
  last_cycle: {
    status: "success",
    started_at: "2026-12-29T12:14:00Z",
    finished_at: "2026-12-29T12:16:00Z",
    tests_seen: 44,
    tests_updated: 0,
    tests_new: 0,
    tests_deactivated: 0,
    errors: 0,
    runs: 2,
  },
  next_scheduled_at: null,
  queued_jobs: 0,
  next_job_at: null,
  last_requested_at: null,
  last_request_failed_jobs: 0,
  last_request_failure: null,
  ...over,
});

const cycleAt = (finished_at: string, status = "success") => ({
  ...sync().last_cycle!,
  status,
  finished_at,
});

describe("platformHealth", () => {
  it("is 100 with nothing to say only when everything passes", () => {
    const health = platformHealth(figures(), [sync()], NOW);
    expect(health).toMatchObject({ score: 100, state: "good", reasons: [] });
  });

  it("does not say a critical or high incident closes by itself", () => {
    const { reasons } = platformHealth(
      figures({ incidents: { critical: 1, high: 1, medium: 1, low: 0 } }),
      [],
      NOW,
    );
    const detail = (id: string) => reasons.find((r) => r.id === id)?.detail;
    expect(detail("incident:critical")).toBe(
      "A critical incident stays open until a person resolves it.",
    );
    expect(detail("incident:high")).toMatch(
      /^A high incident stays open until a person resolves it\./,
    );
    expect(detail("incident:high")).toMatch(
      /never when its calls were refused/,
    );
    expect(detail("incident:medium")).toMatch(/^Most close by themselves/);
  });

  it("falls for an open high incident, which used to leave it at 100", () => {
    const health = platformHealth(
      figures({ incidents: { critical: 0, high: 1, medium: 0, low: 0 } }),
      [sync()],
      NOW,
    );
    expect(health.score).toBe(80);
    expect(health.state).toBe("warn");
    expect(health.reasons).toEqual([
      expect.objectContaining({ label: "1 high incident open", points: 20 }),
    ]);
  });

  it("falls for a failing job, a stale provider and a site that is down, and says why", () => {
    const health = platformHealth(
      figures({
        checks: [
          check("cron:refresh-popular-tests-daily", {
            label: "Popular tests job",
            status: "down",
            detail: "HTTP 401",
            failing_since: "2026-12-29T06:00:00Z",
          }),
          check("site:https://myhealthcheckup.co.uk/", {
            label: "Public site",
            status: "down",
            detail: "HTTP 404",
          }),
        ],
      }),
      [sync({ last_cycle: cycleAt("2026-12-28T06:00:00Z") })],
      NOW,
    );
    expect(health.score).toBe(100 - 8 - 50 - 10);
    expect(health.state).toBe("bad");
    expect(health.reasons.map((r) => r.points)).toEqual([50, 10, 8]);
    expect(health.reasons[2].detail).toBe("HTTP 401 Since 29 Dec, 06:00.");
    expect(health.reasons[1].label).toMatch(/Randox/);
  });

  it("does not charge a provider twice when its check is already down", () => {
    const health = platformHealth(
      figures({
        checks: [
          check("price_sync:randox", { status: "down", detail: "No sync" }),
        ],
      }),
      [sync({ last_cycle: null })],
      NOW,
    );
    expect(health.reasons).toHaveLength(1);
    expect(health.score).toBe(90);
  });

  it("caps a group and never goes below zero", () => {
    const down = Array.from({ length: 30 }, (_, i) =>
      check(`cron:job-${i}`, { status: "down" }),
    );
    const jobs = platformHealth(figures({ checks: down }), [sync()], NOW);
    expect(jobs.score).toBe(60);
    expect(jobs.reasons).toHaveLength(30);
    const all = platformHealth(
      figures({
        checks: [...down, check("site:a", { status: "down" })],
        incidents: { critical: 5, high: 5, medium: 50, low: 50 },
      }),
      [sync()],
      NOW,
    );
    expect(all.score).toBe(0);
  });

  it("falls when the checks themselves have stopped", () => {
    const health = platformHealth(
      figures({
        checks: [check("site:a", { last_checked_at: "2026-12-29T10:00:00Z" })],
      }),
      [sync()],
      NOW,
    );
    expect(health.score).toBe(70);
    expect(health.reasons[0].label).toMatch(/health checks have stopped/);
  });

  it("gives no score on a copy where no check has run", () => {
    const health = platformHealth(figures({ checks: [] }), [], NOW);
    expect(health).toMatchObject({ score: null, state: "unknown" });
  });

  it("sends each check to the page that shows more", () => {
    const to = (id: string) =>
      platformHealth(
        figures({ checks: [check(id, { status: "down" })] }),
        [sync()],
        NOW,
      ).reasons[0].to;
    expect(to("alert_delivery")).toBe("/control/alert-routing");
    expect(to("plugin:search_console")).toBe("/control/plugins");
    expect(to("catalogue_copy")).toBe("/control/automations");
    expect(to("cron:mhc-lml")).toBe("/control/automations");
  });

  it("leaves a name the database already wrote as it is", () => {
    const { reasons } = platformHealth(
      figures({
        checks: [
          check("provider_blogs", {
            status: "down",
            detail:
              "Nothing new or old read from: Lola Health (last read 07/12/2026).",
          }),
          check("price_sync:randox", {
            label: "Price sync: Randox Health",
            status: "down",
            detail: "A sync was incomplete on each of the last three days.",
          }),
        ],
      }),
      [],
      NOW,
    );
    const text = reasons.map((r) => `${r.label} ${r.detail}`).join(" ");
    expect(text).toContain("from: Lola Health (last read");
    expect(text).toContain("Price sync: Randox Health A sync");
  });

  it("names the provider and the plugin, never their ids", () => {
    const { reasons } = platformHealth(
      figures({
        checks: [
          check("result_times:lola-health", {
            label: "Result times read from pages: lola-health",
            status: "down",
            detail: "The last two page reads for lola-health found none.",
          }),
          check("plugin:search_console", {
            label: "AI OS plugin search_console",
            status: "down",
            detail: null,
          }),
          check("provider_blogs", {
            status: "down",
            detail:
              "Nothing new or old read from: lola-health (last read 07/12/2026), randox (never read).",
          }),
        ],
      }),
      [],
      NOW,
    );
    const text = reasons.map((r) => `${r.label} ${r.detail}`).join(" ");
    expect(text).toContain("pages: Lola Health");
    expect(text).toContain("reads for Lola Health found none");
    expect(text).toContain("Google Search Console");
    expect(text).toContain("from: Lola Health (last read 07/12/2026)");
    expect(text).not.toMatch(/lola-health|search_console|randox/);
  });

  it("names a check that failed but does not count yet", () => {
    const health = platformHealth(
      figures({ checks: [check("site:a", { consecutive_failures: 1 })] }),
      [sync()],
      NOW,
    );
    expect(health.score).toBe(100);
    expect(health.watching).toHaveLength(1);
  });
});

describe("staleSyncReason", () => {
  it("covers no sync, a failed one and an old one, and skips a provider with no tests", () => {
    expect(staleSyncReason(sync({ last_cycle: null }), NOW)).toMatch(
      /No price sync/,
    );
    expect(
      staleSyncReason(
        sync({ last_cycle: cycleAt("2026-12-29T12:16:00Z", "error") }),
        NOW,
      ),
    ).toMatch(/failed/);
    expect(
      staleSyncReason(
        sync({ last_cycle: cycleAt("2026-12-28T23:00:00Z") }),
        NOW,
      ),
    ).toMatch(/14 h ago/);
    expect(staleSyncReason(sync(), NOW)).toBeNull();
    expect(
      staleSyncReason(sync({ active_tests: 0, last_cycle: null }), NOW),
    ).toBeNull();
  });
});

describe("a check that has stopped", () => {
  const at = (last_checked_at: string) =>
    platformHealth(
      figures({ checks: [check("site:a", { last_checked_at })] }),
      [sync()],
      NOW,
    );

  it("is not taken for one that passes", () => {
    expect(at("2026-12-29T12:31:00Z").silent).toBe(false);
    const stopped = at("2026-12-29T12:29:00Z");
    expect(stopped).toMatchObject({ silent: true, score: 70 });
    expect(stopped.reasons.map((r) => r.id)).toEqual(["checks-silent"]);
  });

  it("says nothing on a copy where no check has run", () => {
    expect(platformHealth(figures({ checks: [] }), [], NOW)).toMatchObject({
      silent: false,
      score: null,
    });
  });
});

describe("the page behind each check", () => {
  const MIGRATIONS = "supabase/migrations";
  const newest = readdirSync(MIGRATIONS)
    .filter((file) => file.endsWith(".sql"))
    .sort()
    .map((file) => readFileSync(`${MIGRATIONS}/${file}`, "utf8"))
    .filter((sql) =>
      /create or replace function public\.system_health_check\(\)/i.test(sql),
    )
    .at(-1)!;
  // 'check_id', 'price_sync:' || ...   The probes name theirs in the list of
  // requests: 'site:' || u, 'page:' || u, 'sitemap', 'ai_engine'.
  const ids = [
    ...[...newest.matchAll(/'check_id', '([a-z_]+:?)'/g)].map((m) => m[1]!),
    "site:",
    "page:",
    "sitemap",
    "ai_engine",
  ].map((id) => (id.endsWith(":") ? `${id}x` : id));
  const slugs = readFileSync(
    "src/components/control/sectionRegistry.ts",
    "utf8",
  );
  const pageOf = (id: string): string =>
    platformHealth(
      figures({ checks: [check(id, { status: "down" })] }),
      [],
      NOW,
    ).reasons.find((r) => r.id === id)!.to;

  it("finds the checks the database makes", () => {
    expect(ids).toEqual(
      expect.arrayContaining(["provider_blogs", "email_sender", "cron:x"]),
    );
    expect(ids.length).toBeGreaterThan(20);
  });

  it("is a page of Crux Control, and Plugins only for a plugin", () => {
    for (const id of ids) {
      const to = pageOf(id);
      expect(slugs, id).toContain(`slug: "${to.replace("/control/", "")}"`);
      expect(to === "/control/plugins", id).toBe(/plugin/.test(id));
    }
    expect(pageOf("provider_blogs")).toBe("/control/automations");
    expect(pageOf("complaints_unnotified")).toBe("/control/complaints");
  });
});

describe("syncState", () => {
  const at = "2026-12-29T12:58:00Z";

  it("reads only a reported success as Synced", () => {
    expect(syncState(sync(), NOW)).toEqual({ tone: "ok", label: "Synced" });
    expect(
      syncState(sync({ last_cycle: cycleAt(at, "partial") }), NOW),
    ).toEqual({ tone: "warn", label: "Partly synced" });
  });

  it("shows a sync in progress as Running, not as Synced", () => {
    expect(
      syncState(sync({ last_cycle: cycleAt(at, "running") }), NOW),
    ).toEqual({ tone: "idle", label: "Running" });
  });

  it("shows a failure, a cut-off run and an unknown status as Failed", () => {
    for (const status of ["error", "failed", "skipped", ""])
      expect(syncState(sync({ last_cycle: cycleAt(at, status) }), NOW)).toEqual(
        { tone: "error", label: "Failed" },
      );
  });

  it("shows an old success as Out of date", () => {
    expect(
      syncState(sync({ last_cycle: cycleAt("2026-12-28T23:00:00Z") }), NOW),
    ).toEqual({ tone: "error", label: "Out of date" });
  });

  it("covers a provider with no sync and one with no tests", () => {
    expect(syncState(sync({ last_cycle: null }), NOW)).toEqual({
      tone: "error",
      label: "Never synced",
    });
    expect(syncState(sync({ active_tests: 0, last_cycle: null }), NOW)).toEqual(
      { tone: "idle", label: "No tests listed" },
    );
  });
});
