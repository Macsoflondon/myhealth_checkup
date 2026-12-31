/**
 * The Platform health score. It starts at 100 and falls for each thing that is
 * wrong now, and says what each one cost. It is never shown when a figure it
 * needs could not be read.
 */
import type {
  HealthCheck,
  PlatformHealthFigures,
} from "@/api/supabase/control-figures.api";
import type { PriceSyncStatusRow } from "@/api/supabase/priceSync.api";
import { formatAgo, formatDateTime, providerName } from "@/lib/os/format";
import { getOsPlugin } from "../../../supabase/functions/_shared/os/catalog";

interface HealthReason {
  id: string;
  label: string;
  detail: string;
  /** Points taken off. */
  points: number;
  /** The Crux Control page that shows more. */
  to: string;
}

export interface PlatformHealth {
  /** Null when no check has run yet, as on a new copy of the database. */
  score: number | null;
  state: "good" | "warn" | "bad" | "unknown";
  reasons: HealthReason[];
  /** Checks that failed, but not often enough to count yet. */
  watching: HealthCheck[];
  checksRun: number;
  lastCheckedAt: string | null;
  /** The checks have stopped, so every stored "ok" is only the last one known. */
  silent: boolean;
}

type Group = "site" | "page" | "provider" | "job" | "ai" | "other";

/** What one problem costs, and the most a group can take off. */
const COST: Record<Group, { each: number; most: number; to: string }> = {
  site: { each: 50, most: 50, to: "/control/seo-status" },
  page: { each: 20, most: 40, to: "/control/seo-status" },
  provider: { each: 10, most: 40, to: "/control/providers" },
  job: { each: 8, most: 40, to: "/control/automations" },
  ai: { each: 10, most: 20, to: "/control/clinical-safety" },
  other: { each: 8, most: 24, to: "/control/plugins" },
};

/**
 * Checks whose page is not their group's. platform-health.test.ts fails for a
 * new check that would send an admin to Plugins without being about a plugin.
 */
const PAGE: Readonly<Record<string, string>> = {
  accreditation_flags: "/control/accreditation-record",
  alert_delivery: "/control/alert-routing",
  alert_routing: "/control/alert-routing",
  catalogue_copy: "/control/automations",
  catalogue_totals: "/control/test-dashboard",
  complaints_unnotified: "/control/complaints",
  email_sender: "/control/alert-routing",
  price_sync_freeze: "/control/clinical-safety",
  provider_blogs: "/control/automations",
  result_times: "/control/scrapers",
  sitemap: "/control/seo-status",
  yearly_partitions: "/control/automations",
};

const INCIDENT_COST = {
  critical: { each: 40, most: 60 },
  high: { each: 20, most: 40 },
  medium: { each: 3, most: 15 },
  low: { each: 1, most: 5 },
} as const;

/**
 * Whether an open incident can close without a person. The rules are in
 * supabase/functions/soc-cluster/cluster.ts (automaticCloseNote): saying that
 * every incident closes by itself would leave a high one open for ever.
 */
const INCIDENT_CLOSES: Record<keyof typeof INCIDENT_COST, string> = {
  critical: "A critical incident stays open until a person resolves it.",
  high: "A high incident stays open until a person resolves it. The one exception is a function or job that has worked again for a day, and never when its calls were refused.",
  medium:
    "Most close by themselves once nothing new has come in for some days. One behind an open alert waits for the alert.",
  low: "Most close by themselves once nothing new has come in for some days. One behind an open alert waits for the alert.",
};

/** The syncs run every six hours: later than this, two have been missed. */
const STALE_SYNC_MS = 13 * 3_600_000;
/** The checks run every ten minutes: later than this, they have stopped. */
const SILENT_CHECKS_MS = 30 * 60_000;
const SILENT_CHECKS_COST = 30;

function groupOf(checkId: string): Group {
  if (checkId.startsWith("site:")) return "site";
  if (checkId.startsWith("page:")) return "page";
  if (/^(price_sync|listing_age):/.test(checkId)) return "provider";
  if (checkId.startsWith("cron:")) return "job";
  if (checkId.startsWith("ai")) return "ai";
  return "other";
}

/** The page that shows more about one check. */
function pageFor(checkId: string, group: Group): string {
  return PAGE[checkId.split(":")[0]!] ?? COST[group].to;
}

/**
 * The database names a plugin by its id, and a provider too in a row written
 * before migration 20270101170100. An admin reads the name.
 */
export function inWords(check: HealthCheck): HealthCheck {
  const [kind, id] = check.check_id.split(/:(.*)/s);
  // "lola-health (last read 07/12/2026), london-health-company (never read)".
  if (kind === "provider_blogs")
    return {
      ...check,
      detail:
        check.detail?.replace(
          /(?<![A-Za-z])[a-z][a-z-]*(?= \((?:last|never) read)/g,
          providerName,
        ) ?? null,
    };
  if (!id) return check;
  const name = /^(price_sync|listing_age|result_times)$/.test(kind!)
    ? providerName(id)
    : kind === "plugin"
      ? (getOsPlugin(id)?.name ?? id)
      : id;
  return {
    ...check,
    label: check.label.replaceAll(id, name),
    detail: check.detail?.replaceAll(id, name) ?? null,
  };
}

export interface SyncState {
  tone: "ok" | "warn" | "error" | "idle";
  label: string;
}

/**
 * How a provider's last price sync went, judged by its age as well. Only a
 * cycle the database reports as a success reads as Synced: a status this
 * code does not know is shown as a failure, never as a success.
 */
export function syncState(row: PriceSyncStatusRow, now: number): SyncState {
  if (row.active_tests === 0) return { tone: "idle", label: "No tests listed" };
  const status = row.last_cycle?.status;
  if (!row.last_cycle) return { tone: "error", label: "Never synced" };
  if (status === "running") return { tone: "idle", label: "Running" };
  if (status === "error" || status === "failed")
    return { tone: "error", label: "Failed" };
  if (staleSyncReason(row, now)) return { tone: "error", label: "Out of date" };
  if (status === "partial") return { tone: "warn", label: "Partly synced" };
  if (status === "success") return { tone: "ok", label: "Synced" };
  return { tone: "error", label: "Failed" };
}

/** Why a provider's prices may be out of date, or null when they are not. */
export function staleSyncReason(
  row: PriceSyncStatusRow,
  now: number,
): string | null {
  if (row.active_tests === 0) return null;
  const cycle = row.last_cycle;
  if (!cycle) return "No price sync is on record.";
  const at = cycle.finished_at ?? cycle.started_at;
  if (cycle.status === "error" || cycle.status === "failed")
    return `Its last price sync failed (${formatDateTime(at)}).`;
  if (now - Date.parse(at) > STALE_SYNC_MS)
    return `Its last price sync finished ${formatAgo(at, new Date(now))}. It should run every six hours.`;
  return null;
}

const plural = (n: number, one: string): string =>
  `${n} ${one}${n === 1 ? "" : "s"}`;

export function platformHealth(
  figures: PlatformHealthFigures,
  syncs: readonly PriceSyncStatusRow[],
  now: number = Date.now(),
): PlatformHealth {
  const reasons: HealthReason[] = [];
  const spent = new Map<string, number>();
  const takeOff = (
    group: string,
    cost: { each: number; most: number },
    count = 1,
  ): number => {
    const used = spent.get(group) ?? 0;
    const points = Math.min(cost.each * count, cost.most - used);
    spent.set(group, used + points);
    return points;
  };

  for (const severity of ["critical", "high", "medium", "low"] as const) {
    const open = figures.incidents[severity];
    if (open > 0)
      reasons.push({
        id: `incident:${severity}`,
        label: `${plural(open, `${severity} incident`)} open`,
        detail: INCIDENT_CLOSES[severity],
        points: takeOff(`incident:${severity}`, INCIDENT_COST[severity], open),
        to: "/control/soc-watch?tab=incidents",
      });
  }

  const problems = figures.checks
    .filter((check) => check.status !== "ok")
    .map(inWords);
  for (const check of problems) {
    const group = groupOf(check.check_id);
    reasons.push({
      id: check.check_id,
      label: check.label,
      detail: [
        check.detail ?? "The check gave no reason.",
        check.failing_since
          ? `Since ${formatDateTime(check.failing_since)}.`
          : "",
      ]
        .join(" ")
        .trim(),
      points: takeOff(group, COST[group]),
      to: pageFor(check.check_id, group),
    });
  }

  // A provider whose health check already says so is not charged twice.
  const named = new Set(problems.map((check) => check.check_id));
  for (const row of syncs) {
    if (named.has(`price_sync:${row.provider_id}`)) continue;
    const stale = staleSyncReason(row, now);
    if (stale)
      reasons.push({
        id: `price_sync:${row.provider_id}`,
        label: `${providerName(row.provider_id)} prices may be out of date`,
        detail: stale,
        points: takeOff("provider", COST.provider),
        to: COST.provider.to,
      });
  }

  const lastCheckedAt = figures.checks.reduce<string | null>(
    (latest, check) =>
      !latest || check.last_checked_at > latest
        ? check.last_checked_at
        : latest,
    null,
  );
  const silent =
    lastCheckedAt !== null &&
    now - Date.parse(lastCheckedAt) > SILENT_CHECKS_MS;
  if (silent)
    reasons.push({
      id: "checks-silent",
      label: "The health checks have stopped",
      detail: `They run every ten minutes and last ran ${formatAgo(lastCheckedAt, new Date(now))}, so a new fault would not show here.`,
      points: SILENT_CHECKS_COST,
      to: "/control/automations",
    });

  const score = lastCheckedAt
    ? Math.max(0, 100 - reasons.reduce((sum, r) => sum + r.points, 0))
    : null;
  return {
    score,
    state:
      score === null
        ? "unknown"
        : score >= 85
          ? "good"
          : score >= 60
            ? "warn"
            : "bad",
    reasons: reasons.sort((a, b) => b.points - a.points),
    watching: figures.checks
      .filter(
        (check) => check.status === "ok" && check.consecutive_failures > 0,
      )
      .map(inWords),
    checksRun: figures.checks.length,
    lastCheckedAt,
    silent,
  };
}
