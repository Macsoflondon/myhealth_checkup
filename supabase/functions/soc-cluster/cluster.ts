// Pure incident rules for soc-cluster. No Deno, npm or network imports, so the
// tests exercise the same code the function runs.
//
// 2026-12-14: an incident is keyed by its source and entity, not by the hour.
// A new signal joins the open or acknowledged incident for the same source
// and entity. An incident is created only when none is open. The hour used to
// be part of the match, so one ongoing problem opened a new incident every
// hour.

export type Severity = "critical" | "high" | "medium" | "low" | "info";
const SEV_RANK: Record<Severity, number> = {
  critical: 5,
  high: 4,
  medium: 3,
  low: 2,
  info: 1,
};
export const higherSeverity = (a: Severity, b: Severity): Severity =>
  SEV_RANK[a] >= SEV_RANK[b] ? a : b;

export const MAX_SAMPLE_IDS = 20;
export const SCRAPER_ALERTS_CLEARED_NOTE =
  "Underlying scraper alerts acknowledged";

export interface RawSignal {
  id: string;
  source: string;
  entity: string;
  severity: Severity;
  title: string;
  summary: string;
  occurredAt: string;
}

export interface Cluster {
  /** Stored on a newly created incident. Never used to find one. */
  cluster_key: string;
  /** "base", "anomaly" or "pattern:<rule>". Kinds never share an incident. */
  kind: string;
  source: string;
  entity: string;
  severity: Severity;
  title: string;
  summary: string;
  first_seen_at: string;
  last_seen_at: string;
  signals: Array<{ id: string; at: string }>;
}

export function hourBucket(iso: string): string {
  const d = new Date(iso);
  return `${d.getUTCFullYear()}-${d.getUTCMonth() + 1}-${d.getUTCDate()}T${d.getUTCHours()}`;
}

/** The kind of incident a stored cluster_key belongs to, old keys included. */
export function incidentKind(clusterKey: string): string {
  if (clusterKey.startsWith("anomaly::")) return "anomaly";
  if (clusterKey.startsWith("pattern::"))
    return `pattern:${clusterKey.split("::")[1] ?? ""}`;
  return "base";
}

/** One cluster per source and entity, whatever hour its signals arrived. */
export function clusterSignals(signals: RawSignal[]): Cluster[] {
  const clusters = new Map<string, Cluster>();
  for (const s of signals) {
    const key = `${s.source}::${s.entity}`;
    const existing = clusters.get(key);
    if (existing) {
      existing.signals.push({ id: s.id, at: s.occurredAt });
      existing.severity = higherSeverity(existing.severity, s.severity);
      if (s.occurredAt < existing.first_seen_at)
        existing.first_seen_at = s.occurredAt;
      if (s.occurredAt > existing.last_seen_at)
        existing.last_seen_at = s.occurredAt;
    } else {
      clusters.set(key, {
        cluster_key: `${key}::${hourBucket(s.occurredAt)}`,
        kind: "base",
        source: s.source,
        entity: s.entity,
        severity: s.severity,
        title: s.title,
        summary: s.summary,
        first_seen_at: s.occurredAt,
        last_seen_at: s.occurredAt,
        signals: [{ id: s.id, at: s.occurredAt }],
      });
    }
  }
  return Array.from(clusters.values());
}

export interface OpenIncident {
  id: string;
  cluster_key: string;
  signal_count: number | null;
  sample_signal_ids: string[] | null;
  severity: string;
  last_seen_at: string;
}

/** The open incident a cluster belongs to: same kind, most recently seen. */
export function findOpenIncident(
  candidates: OpenIncident[],
  cluster: Cluster,
): OpenIncident | null {
  return (
    candidates
      .filter((incident) => incidentKind(incident.cluster_key) === cluster.kind)
      .sort((a, b) => b.last_seen_at.localeCompare(a.last_seen_at))[0] ?? null
  );
}

export interface IncidentMerge {
  added: number;
  new_ids: string[];
  patch: {
    signal_count: number;
    sample_signal_ids: string[];
    severity: Severity;
    last_seen_at: string;
  };
}

/**
 * What attaching a cluster to an open incident changes, or null when it
 * brings nothing new. A signal counts once: it is new when its id is not
 * among the samples and, once the 20 samples are full, when it arrived after
 * the incident was last seen.
 */
export function mergeIntoIncident(
  incident: OpenIncident,
  cluster: Cluster,
): IncidentMerge | null {
  const samples = [...(incident.sample_signal_ids ?? [])];
  const known = new Set(samples);
  const full = samples.length >= MAX_SAMPLE_IDS;
  const lastSeen = Date.parse(incident.last_seen_at);
  const fresh = cluster.signals.filter(
    (signal) =>
      !known.has(signal.id) && (!full || Date.parse(signal.at) > lastSeen),
  );
  if (fresh.length === 0) return null;
  for (const signal of fresh) {
    if (samples.length >= MAX_SAMPLE_IDS) break;
    samples.push(signal.id);
  }
  return {
    added: fresh.length,
    new_ids: fresh.slice(0, 10).map((signal) => signal.id),
    patch: {
      signal_count: (incident.signal_count ?? 0) + fresh.length,
      sample_signal_ids: samples,
      severity: higherSeverity(incident.severity as Severity, cluster.severity),
      last_seen_at:
        Date.parse(cluster.last_seen_at) > lastSeen
          ? cluster.last_seen_at
          : incident.last_seen_at,
    },
  };
}

/**
 * True when every scraper alert behind an incident has been acknowledged.
 * An alert that no longer exists counts as cleared. An incident with no
 * sample ids is never auto-resolved.
 */
export function scraperAlertsCleared(
  sampleIds: readonly string[] | null,
  alerts: ReadonlyArray<{ id: string; acknowledged: boolean }>,
): boolean {
  if (!sampleIds || sampleIds.length === 0) return false;
  const state = new Map(alerts.map((alert) => [alert.id, alert.acknowledged]));
  return sampleIds.every((id) => state.get(id) !== false);
}
